export type Rect = [number, number, number, number];

/** Spaces that can be reserved on a page: left, top, width and height in points. */
export const AD_SHAPES: { key: string; label: string; rect: Rect }[] = [
  { key: "quarter", label: "Quarter page, right", rect: [384, 420, 336, 324] },
  { key: "quarter-left", label: "Quarter page, left", rect: [36, 420, 336, 324] },
  { key: "bottom", label: "Strip across the foot", rect: [36, 600, 684, 144] },
  { key: "half", label: "Half page, foot", rect: [36, 424, 684, 320] },
  { key: "side", label: "Column on the right", rect: [552, 100, 168, 644] },
  { key: "vertical-half", label: "Half page, right", rect: [378, 100, 342, 644] },
  { key: "full", label: "Full page, inside the border", rect: [36, 100, 684, 644] },
  { key: "bleed", label: "Full page, to the edges", rect: [0, 0, 756, 792] },
];

export const overlaps = (a: readonly number[], b: readonly number[]) =>
  a[0] < b[0] + b[2] && b[0] < a[0] + a[2] && a[1] < b[1] + b[3] && b[1] < a[1] + a[3];
