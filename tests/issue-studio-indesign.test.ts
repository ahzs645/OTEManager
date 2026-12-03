// @vitest-environment node
import { createHash } from "node:crypto";
import JSZip from "jszip";
import { expect, test } from "vitest";
import { buildInDesignPackage } from "../server/issue-studio-indesign";

async function recordedComposition() {
  const native = new JSZip();
  native.file("document.json", JSON.stringify({ assets: { "7": { name: "photo.jpeg" } } }));
  native.file("assets/7.jpg", Buffer.from("original graphic"));
  const fonts = new JSZip();
  fonts.file("SourceSerif4-Regular.ttf", Buffer.from("body font"));
  fonts.file("HelveticaNeueCondensedBlack.ttf", Buffer.from("system font copy"));
  fonts.file("OFL-SourceSerif4.txt", "font license");
  const files = new Map([
    ["issue.idml", Buffer.from("exact exported IDML")],
    ["proof.pdf", Buffer.from("exact proof")],
    ["issue.designcraft", await native.generateAsync({ type: "nodebuffer" })],
    ["document-fonts.zip", await fonts.generateAsync({ type: "nodebuffer" })],
  ]);
  const artifacts = Array.from(files, ([name, bytes]) => ({
    name,
    bytes: bytes.length,
    path: `issue-studio/issue-a/compositions/check/${name}`,
    sha256: createHash("sha256").update(bytes).digest("hex"),
  }));
  return { artifacts, files, storage: { getFile: async (path: string) => files.get(path.split("/").at(-1)!) ?? null } };
}

test("the handoff preserves the recorded IDML and bundles its artwork and fonts", async () => {
  const { artifacts, storage } = await recordedComposition();
  const archive = await buildInDesignPackage("issue-a", 8, artifacts, storage);
  expect(await archive.file("issue.idml")?.async("string")).toBe("exact exported IDML");
  expect(await archive.file("proof.pdf")?.async("string")).toBe("exact proof");
  expect(await archive.file("Links/photo.jpeg")?.async("string")).toBe("original graphic");
  expect(await archive.file("Document Fonts/SourceSerif4-Regular.ttf")?.async("string")).toBe("body font");
  expect(await archive.file("Helvetica Neue Fonts/HelveticaNeueCondensedBlack.ttf")?.async("string")).toBe("system font copy");
  expect(archive.file("issue.designcraft")).toBeNull();
  expect(JSON.parse((await archive.file("Revision.json")?.async("string"))!)).toMatchObject({ issueId: "issue-a", revision: 8 });
});

test("a package cannot use another issue's artifacts or silently change the checked IDML", async () => {
  const { artifacts, files, storage } = await recordedComposition();
  await expect(buildInDesignPackage("issue-b", 8, artifacts, storage)).rejects.toThrow("Missing recorded");
  files.set("issue.idml", Buffer.from("changed composition"));
  await expect(buildInDesignPackage("issue-a", 8, artifacts, storage)).rejects.toThrow("does not match the composition record");
});
