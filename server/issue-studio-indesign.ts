import { createHash } from "node:crypto";
import { PassThrough, Readable } from "node:stream";
import JSZip from "jszip";
import { query } from "./convex";
import { getStorage } from "../storage";
import { validateFilePath } from "../shared/file-path";
import type { StorageProvider } from "../storage/types";

type Artifact = { name: string; path: string; bytes: number; sha256: string };
const required = ["issue.idml", "proof.pdf", "issue.designcraft", "document-fonts.zip"] as const;
const MAX_PACKAGE_BYTES = 256 * 1024 * 1024;

export async function buildInDesignPackage(
  issueId: string,
  revision: number,
  artifacts: Artifact[],
  storage: Pick<StorageProvider, "getFile">,
) {
  const records = required.map((name) => {
    const artifact = artifacts.find((item) => item.name === name);
    const path = artifact && validateFilePath(artifact.path);
    if (!artifact || !path?.startsWith(`issue-studio/${issueId}/compositions/`) ||
        !Number.isSafeInteger(artifact.bytes) || artifact.bytes <= 0) {
      throw Error(`Missing recorded ${name}`);
    }
    return artifact;
  });
  if (records.reduce((total, artifact) => total + artifact.bytes, 0) > MAX_PACKAGE_BYTES)
    throw Error("The recorded issue is too large for a single download.");

  const archive = new JSZip();
  for (const record of records) {
    const data = await storage.getFile(record.path);
    if (!data || data.length !== record.bytes ||
        createHash("sha256").update(data).digest("hex") !== record.sha256) {
      throw Error(`Stored ${record.name} does not match the composition record.`);
    }

    if (record.name === "document-fonts.zip") {
      const fonts = await JSZip.loadAsync(data);
      for (const entry of Object.values(fonts.files)) {
        if (entry.dir) continue;
        if (!/^[a-z0-9_.-]+\.(?:[ot]tf|ttc|txt)$/i.test(entry.name))
          throw Error("Unexpected entry in the recorded font package.");
        // macOS already supplies these faces. Keep the copies available
        // without auto-activating conflicting family names in InDesign.
        const folder = entry.name.startsWith("HelveticaNeue") ? "Helvetica Neue Fonts" : "Document Fonts";
        archive.file(`${folder}/${entry.name}`, await entry.async("nodebuffer"));
      }
    } else if (record.name === "issue.designcraft") {
      const native = await JSZip.loadAsync(data);
      const document = await native.file("document.json")?.async("string");
      if (!document) throw Error("The recorded document has no artwork inventory.");
      const { assets } = JSON.parse(document) as { assets: Record<string, { name: string }> };
      for (const entry of Object.values(native.files)) {
        const id = /^assets\/(\d+)\.[a-z0-9]+$/i.exec(entry.name)?.[1];
        if (!id) continue;
        const name = assets[id]?.name;
        if (!name || !/^[a-z0-9_.-]+\.[a-z0-9]+$/i.test(name))
          throw Error("An artwork filename is missing or invalid.");
        const bytes = await entry.async("nodebuffer");
        const existing = archive.file(`Links/${name}`);
        if (existing && !bytes.equals(await existing.async("nodebuffer")))
          throw Error(`Two different graphics share the name ${name}.`);
        archive.file(`Links/${name}`, bytes);
      }
    } else {
      archive.file(record.name, data);
    }
  }

  archive.file("Revision.json", JSON.stringify({
    issueId, revision, artifacts: records.map(({ name, sha256 }) => ({ name, sha256 })),
  }, null, 2));
  archive.file("Open Me.txt", [
    `OTE Issue Studio · saved revision ${revision}`,
    "",
    "Extract the full ZIP, then open issue.idml in Adobe InDesign and save a copy as INDD.",
    "Keep Document Fonts and Links next to the document. The IDML also embeds placed artwork.",
    "If a graphic needs relinking, choose its matching filename in Links.",
    "On macOS, use its installed Helvetica Neue faces. The supplied copies are in",
    "Helvetica Neue Fonts to avoid duplicate automatic activation.",
    "",
    "The PDF is the saved layout proof. Check fonts, links and text fit in Adobe before printing.",
    "Upload the saved INDD under Saved history in Issue Studio to keep the editable copy on the server.",
  ].join("\n"));
  return archive;
}

export async function handleInDesignPackage(request: Request, issueId: string) {
  const jobId = new URL(request.url).searchParams.get("job") ?? "";
  if (!/^[a-zA-Z0-9_-]{1,100}$/.test(issueId) || !/^[a-zA-Z0-9_-]{1,100}$/.test(jobId))
    return Response.json({ error: "Choose a completed issue composition." }, { status: 400 });

  const recorded = await query("getIssueCompositionJob", { issueId, jobId }).catch(() => null);
  const job = recorded?.job;
  if (!job) return Response.json({ error: "Composition not found." }, { status: 404 });
  const revision = job.result?.composition?.revision;
  if (job.status !== "completed" || !Number.isSafeInteger(revision))
    return Response.json({ error: "Compose this revision before downloading the handoff." }, { status: 409 });

  try {
    const archive = await buildInDesignPackage(issueId, revision, job.result.artifacts, getStorage());
    const source = archive.generateNodeStream({ streamFiles: true });
    const output = new PassThrough();
    source.on("error", (error) => output.destroy(error));
    output.once("close", () => source.pause());
    source.pipe(output);
    const stream = Readable.toWeb(output);
    return new Response(stream as ReadableStream<Uint8Array>, {
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": `attachment; filename="ote-indesign-revision-${revision}.zip"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    console.error("InDesign handoff failed:", error);
    return Response.json({ error: "The recorded InDesign handoff could not be assembled." }, { status: 500 });
  }
}
