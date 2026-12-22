import { memo, useId, type KeyboardEvent, type PointerEvent } from "react";
import { type ArtManifest, type LiveFrame, type LivePage } from "./live-tools";

type Rect = [number, number, number, number];
const NAMES: Record<string, string> = { headline: "Headline", byline: "Byline", body: "Article text", caption: "Caption", photo: "Photo", ad: "Advertisement", piece: "Feature", text: "Text", folio: "Folio" };
export function frameName(frame: LiveFrame) {
  if (frame.section) return "Section";
  if (frame.id.startsWith("quote-")) return "Pull quote";
  if (frame.id.startsWith("cover-")) return { "cover-photo": "Cover photo", "cover-line": "Cover line", "cover-date": "Cover date", "cover-year": "Cover year", "cover-issue": "Issue number", "cover-volume": "Volume" }[frame.id] ?? "Featured story";
  if (frame.id === "open-space") return "Open space";
  if (frame.role === "caption" && frame.slot.captionPart === "credit") return "Photo credit";
  return NAMES[frame.role] ?? "Frame";
}
/** Page furniture is part of the design; it is not a thing to pick. */
export const selectable = (frame: LiveFrame) => !frame.slot?.sectionPhoto && !frame.slot?.sectionLayer && frame.role !== "wrap" && frame.role !== "folio" && !(frame.role === "text" && !frame.id.startsWith("quote-") && !frame.id.startsWith("cover-"));

const turned = (frame: LiveFrame) => frame.slot?.turn ? `rotate(${frame.slot.turn} ${(frame.rect[0] + frame.rect[2]) / 2} ${(frame.rect[1] + frame.rect[3]) / 2})` : undefined;
/** The outline of a hand-drawn shape: a curve between points that have handles, a line between those that do not. */
const outline = (points: number[][], curve: ((number[] | null)[] | null)[]) => points.map((p, i) => { if (!i) return `M${p.join(" ")}`; const out = curve[i - 1]?.[1] ?? points[i - 1], into = curve[i]?.[0] ?? p; return `C${out.join(" ")} ${into.join(" ")} ${p.join(" ")}`; }).join("") + "Z";

function Photo({ frame, width, id }: { frame: LiveFrame; width: number; id: string }) {
  const [x, y, r, b] = frame.rect, w = r - x, h = b - y, pdf = frame.path?.endsWith(".pdf");
  const asset = frame.slot.previewAsset ?? frame.path;
  const href = frame.photo ? `${frame.photo.url}?w=${width}` : asset && frame.assetRoot === "library" ? `/designcraft/${asset}` : null;
  const border = frame.stroke && <rect x={x} y={y} width={w} height={h} fill="none" stroke={frame.stroke.colour} strokeWidth={frame.stroke.weight} />;
  if (!href || (pdf && !frame.slot.previewAsset && frame.assetRoot === "library")) {
    const artwork = frame.slot.asset?.startsWith("assets/user-reservation-");
    return <g><rect x={x} y={y} width={w} height={h} fill="#eef1ee" stroke="#9aa89d" strokeDasharray="5 4" /><text x={x + w / 2} y={y + h / 2} textAnchor="middle" dominantBaseline="middle" fontSize={Math.min(15, w / 14)} fill="#5c6a60" fontFamily="var(--font-sans)">{artwork ? "Ad artwork received" : frame.id === "cover-photo" && /^assets\/(user-|cover-photo\.)/.test(frame.path ?? "") ? "Your uploaded cover photo" : frame.label || (frame.role === "photo" ? "No photo" : "Reserved space")}</text></g>;
  }
  let place: Record<string, number | string> = { x, y, width: w, height: h, preserveAspectRatio: frame.fit === "contain" ? "xMidYMid meet" : "xMidYMid slice" };
  if (frame.size && frame.fit !== "contain") {
    const { width: iw, height: ih } = frame.size, scale = Math.max(w / iw, h / ih) * (frame.zoom ?? 1), f = frame.focus ?? { x: 0.5, y: 0.5 };
    place = { x: x + Math.max(w - iw * scale, Math.min(0, w / 2 - f.x * iw * scale)), y: y + Math.max(h - ih * scale, Math.min(0, h / 2 - f.y * ih * scale)), width: iw * scale, height: ih * scale, preserveAspectRatio: "none" };
  }
  return <g transform={turned(frame)}><clipPath id={id}><rect x={x} y={y} width={w} height={h} /></clipPath><g clipPath={`url(#${id})`}><image href={href} {...place} /></g>{border}</g>;
}

const Lines = ({ frame, greek }: { frame: LiveFrame; greek: boolean }) => greek && (frame.role === "body" || frame.structured)
  ? <path d={(frame.lines ?? []).map((l) => `M${l.x.toFixed(1)} ${(l.y - 2.6).toFixed(1)}h${Math.max(2, Math.min(l.width + l.word * 8, l.right - l.x)).toFixed(1)}`).join("")} stroke="#8d938f" strokeWidth={3.6} />
  : <>{(frame.lines ?? []).map((line, i) => <text key={i} y={line.y} transform={line.turn && `rotate(${line.turn.join(" ")})`} style={{ whiteSpace: "pre" }}>{line.runs.map((run, k) => <tspan key={k} x={run.x} fontFamily={run.family} fontSize={run.size} fill={run.colour} {...(run.spacing ? { letterSpacing: run.spacing } : {})} {...(line.word ? { wordSpacing: line.word } : {})}>{run.text}</tspan>)}</text>)}</>;

/** A section's boxes, rules, bubbles and bars. Frames are drawn in order, so a bubble can lie over a portrait. */
const Decor = ({ frame }: { frame: LiveFrame }) => <>{(frame.decor ?? []).map((d, i) => {
  const paint = { fill: d.colour ?? "none", ...(d.stroke ? { stroke: d.stroke.colour, strokeWidth: d.stroke.weight, ...(d.stroke.dash ? { strokeDasharray: d.stroke.dash.join(" ") } : {}) } : {}) };
  if (d.points && d.curve) return <path key={i} d={outline(d.points, d.curve)} {...paint} />;
  if (d.points) return d.open ? <polyline key={i} points={d.points.map((p) => p.join(",")).join(" ")} {...paint} /> : <polygon key={i} points={d.points.map((p) => p.join(",")).join(" ")} {...paint} />;
  const [x, y, r, b] = d.rect!;
  return <rect key={i} x={x} y={y} width={r - x} height={b - y} rx={d.radius ?? 0} {...paint} />;
})}</>;

export type PageViewProps = {
  set: LivePage; art: ArtManifest; numberFamily: (family: string, style: string) => { name: string; ascent: number }; imageWidth?: number; greek?: boolean; view?: Rect; label?: string;
  selected?: string | null; onSelect?: (frame: LiveFrame | null) => void; onPhotoDrag?: (event: PointerEvent<SVGElement>, frame: LiveFrame) => void; marks?: boolean;
};
/** One page, drawn from Pretext's line positions. The same component draws the page, the page strip and every variant. */
export const PageView = memo(function PageView({ set, art, numberFamily, imageWidth = 960, greek = false, view, label, selected, onSelect, onPhotoDrag, marks = false }: PageViewProps) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, ""), side = set.pageNumber % 2 === 0 ? "left" : "right", { template } = set.page;
  const layer = set.design && set.art ? art.art[`${set.design}-${set.art === "interior" ? side : set.art}`] : null, over = set.design && (template.overArt || set.art) === "cover" ? art.art[`${set.design}-cover-over`] : null;
  const images = set.frames.filter((f) => ["photo", "ad", "piece"].includes(f.role) && !f.structured), texts = set.frames.filter((f) => !images.includes(f) && f.role !== "wrap");
  const face = layer?.number && numberFamily(layer.number.fontFamily, layer.number.fontStyle);
  const [vx, vy, vr, vb] = view ?? [0, 0, 756, 792];
  const press = (event: KeyboardEvent, frame: LiveFrame) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); onSelect?.(frame); } };
  return (
    <svg className="live-page" viewBox={`${vx} ${vy} ${vr - vx} ${vb - vy}`} role={onSelect ? "group" : "img"} aria-label={label ?? `Page ${set.pageNumber}`} onClick={onSelect ? (e) => { if (e.target === e.currentTarget || (e.target as Element).classList.contains("live-paper")) onSelect(null); } : undefined}>
      <rect className="live-paper" width={756} height={792} fill="#fff" />
      {layer && <image href={`/designcraft/page-art/${layer.file}`} width={756} height={792} style={{ pointerEvents: "none" }} />}
      {layer?.number && face && !template.source && <text x={layer.number.x} y={layer.number.top + face.ascent * layer.number.size} textAnchor="middle" fontFamily={face.name} fontSize={layer.number.size} fill="#fff">{set.pageNumber}</text>}
      {set.frames.map((f, i) => images.includes(f) ? <Photo key={f.id} frame={f} width={imageWidth} id={`${uid}c${i}`} /> : f.decor?.length ? <g key={f.id} style={{ pointerEvents: "none" }}><Decor frame={f} /></g> : null)}
      {over && <image href={`/designcraft/page-art/${over.file}`} width={756} height={792} style={{ pointerEvents: "none" }} />}
      {template.border && <rect x={30} y={30} width={696} height={732} fill="none" stroke="#2f6b3c" strokeWidth={2} />}
      <g style={{ pointerEvents: "none" }}>{texts.map((f) => <Lines key={f.id} frame={f} greek={greek} />)}</g>
      {onSelect && set.frames.filter(selectable).map((f) => {
        const [x, y, r, b] = f.rect, on = selected === f.id, text = (f.text ?? f.photo?.captionText ?? f.photo?.caption ?? "").slice(0, 80), story = f.role === "body" ? `, ${set.page.articleIds.length > 1 ? `story ${(f.articleIndex ?? 0) + 1}` : ""}` : "";
        return <rect key={f.id} className={`live-hit${on ? " selected" : ""}`} data-frame={f.id} data-role={f.role} x={x - 2} y={y - 2} width={r - x + 4} height={b - y + 4} rx={2} tabIndex={0} role="button" aria-pressed={on} aria-label={`${frameName(f)}${text ? `: ${text}` : story}`} onClick={(e) => { e.stopPropagation(); onSelect(f); }} onKeyDown={(e) => press(e, f)} onPointerDown={on && f.role === "photo" && onPhotoDrag ? (e) => onPhotoDrag(e, f) : undefined} style={on && f.role === "photo" && onPhotoDrag ? { cursor: "grab", touchAction: "none" } : undefined} />;
      })}
      {marks && set.frames.filter((f) => f.section && f.over != null).map((f) => <g key={f.id} style={{ pointerEvents: "none" }}><rect x={f.rect[2] - 62} y={f.rect[3] - 16} width={62} height={17} rx={3} fill="#c62828" /><text x={f.rect[2] - 31} y={f.rect[3] - 4} fill="#fff" fontSize={11} fontWeight={600} textAnchor="middle" fontFamily="var(--font-sans)">Too long</text></g>)}
      {marks && set.frames.filter((f) => f.role === "body" && f.last && f.overset && !set.more?.includes(f.articleId ?? "")).map((f) => <g key={f.id} style={{ pointerEvents: "none" }}><rect x={f.rect[2] - 62} y={f.rect[3] - 16} width={62} height={17} rx={3} fill="#c62828" /><text x={f.rect[2] - 31} y={f.rect[3] - 4} fill="#fff" fontSize={11} fontWeight={600} textAnchor="middle" fontFamily="var(--font-sans)">Text over</text></g>)}
    </svg>
  );
});
