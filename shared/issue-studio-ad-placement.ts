import type { IssueStudioReservation, IssueStudioState } from "./issue-studio";

type Bounds = [number, number, number, number];
type Frame = {
  id: string;
  role: string;
  rect: Bounds;
  enabled?: boolean;
  columns?: number;
  [key: string]: unknown;
};
type Template = {
  id: string;
  kind: string;
  slots: Frame[];
  source?: unknown;
  reservationLayout?: { sourceSlots?: Frame[]; reservationOnly?: boolean; signature?: string; regions?: Bounds[] };
  [key: string]: unknown;
};
type SavedPage = {
  id: string;
  pageNumber: number;
  mode: string;
  template: Template;
  baseTemplate?: Template;
  blocks?: { id: string; [key: string]: unknown }[];
};

const area = ([x, y, right, bottom]: Bounds) => (right - x) * (bottom - y);
const overlaps = (a: Bounds, b: Bounds) =>
  a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
const bounds = ({ rect: [x, y, width, height] }: IssueStudioReservation): Bounds => [x, y, x + width, y + height];
const reservationId = (id: string) => "studio-reservation-" + id;
const savedPages = (state: IssueStudioState) =>
  (Array.isArray(state.plannerState?.savedPages) ? state.plannerState.savedPages : []) as SavedPage[];
const protectedPage = (state: IssueStudioState, page: SavedPage) =>
  page.mode === "preserve" || !!page.template.source ||
  state.pages.some(item => item.id === page.id && item.locked) ||
  state.placements.some(item => item.locked && item.pageIds.includes(page.id));
const editorialSlots = (page: SavedPage) =>
  (page.template.reservationLayout?.reservationOnly ? page.template.reservationLayout.sourceSlots ?? page.template.slots : page.template.slots)
    .filter(slot => !slot.id.startsWith("studio-reservation-"));

function reflowBody(frame: Frame, ad: Bounds): Frame | undefined {
  if (!overlaps(frame.rect, ad)) return frame;
  const [x, y, right, bottom] = frame.rect;
  const choices: Bounds[] = [
    [x, y, Math.min(right, ad[0]), bottom],
    [Math.max(x, ad[2]), y, right, bottom],
    [x, y, right, Math.min(bottom, ad[1])],
    [x, Math.max(y, ad[3]), right, bottom],
  ];
  const rect = choices.filter(r => r[2] - r[0] >= 110 && r[3] - r[1] >= 60)
    .sort((a, b) => area(b) - area(a))[0];
  if (!rect) return undefined;
  const columns = Math.max(1, Math.min(frame.columns ?? 1, Math.floor((rect[2] - rect[0]) / 145)));
  return { ...frame, rect, columns };
}

const bodyArea = (frames: Frame[]) => frames.filter(slot => slot.role === "body" && slot.enabled !== false)
  .reduce((sum, slot) => sum + area(slot.rect), 0);

function placements(state: IssueStudioState, ad: IssueStudioReservation) {
  const saved = savedPages(state);
  const from = saved.find(page => page.pageNumber === ad.pageNumber);
  if (!from || ad.locked || ad.kind === "editorial" || ad.pageNumber === state.pageBudget ||
      protectedPage(state, from)) return [];
  const footprint = bounds(ad);
  const gutter: Bounds = [footprint[0] - 8, footprint[1] - 8, footprint[2] + 8, footprint[3] + 8];
  return saved.flatMap(page => {
    if (page.pageNumber <= 1 || page.pageNumber >= state.pageBudget || page.pageNumber === ad.pageNumber ||
        protectedPage(state, page) || page.template.kind === "cover" ||
        state.reservations.some(other => other.pageNumber === page.pageNumber && overlaps(bounds(other), gutter))) return [];
    const slots = editorialSlots(page);
    if (slots.some(slot => slot.enabled !== false && slot.role !== "body" && overlaps(slot.rect, footprint))) return [];
    const frames = slots.map(slot => slot.role === "body" && slot.enabled !== false ? reflowBody(slot, gutter) : slot);
    if (frames.some(frame => !frame)) return [];
    const untrimmed = bodyArea(slots);
    const retained = untrimmed ? bodyArea(frames as Frame[]) / untrimmed : 1;
    return [{ pageNumber: page.pageNumber, retained, slots: frames as Frame[] }];
  }).sort((a, b) => b.retained - a.retained || a.pageNumber - b.pageNumber);
}

export function suggestAdPages(state: IssueStudioState, ad: IssueStudioReservation) {
  return placements(state, ad).map(({pageNumber, retained}) => ({pageNumber, retained}));
}

export function moveIssueAd(state: IssueStudioState, id: string, pageNumber: number): IssueStudioState | undefined {
  if (!state.plannerState) return undefined;
  const ad = state.reservations.find(reservation => reservation.id === id);
  const target = ad && placements(state, ad).find(page => page.pageNumber === pageNumber);
  if (!ad || !target) return undefined;
  const reservations = state.reservations.map(item => item.id === id ? { ...item, pageNumber } : item);
  const saved = savedPages(state).map(page => {
    if (page.pageNumber !== ad.pageNumber && page.pageNumber !== pageNumber) return page;
    const content = page.pageNumber === pageNumber ? target.slots : editorialSlots(page);
    const reserved = reservations.filter(item => item.pageNumber === page.pageNumber).map(item => ({
      id: reservationId(item.id), type: item.kind === "editorial" ? "custom" : "ad",
      name: item.name || "Reserved space", fieldKey: reservationId(item.id), rect: bounds(item),
      ...(item.artworkPath ? {
        asset: "assets/user-reservation-" + item.id + "." + item.artworkPath.split(".").pop(),
        fit: "contain",
      } : {}),
    }));
    const reservationSlots: Frame[] = reserved.map(block => ({
      id: block.id, role: block.type === "ad" ? "ad" : "piece",
      blockType: block.type, rect: block.rect, text: block.name,
      ...(block.asset ? {asset:block.asset,fit:block.fit,assetRoot:"issue"} : {}),
    }));
    const template: Template = { ...page.template, slots: [...content, ...reservationSlots] };
    if (reservationSlots.length) template.reservationLayout = {
      sourceSlots: content, reservationOnly: true, signature: "",
      regions: content.filter(slot => slot.role === "body").map(slot => slot.rect),
    };
    else delete template.reservationLayout;
    const next = {
      ...page, template, baseTemplate: template,
      blocks: [...reserved, ...(page.blocks ?? []).filter(block => !block.id.startsWith("studio-reservation-"))],
    };
    return next;
  });
  const currentId = (state.plannerState.baseTemplate as Template | undefined)?.id;
  const active = currentId ? saved.find(page => page.baseTemplate?.id === currentId &&
    (page.pageNumber === ad.pageNumber || page.pageNumber === pageNumber)) : undefined;
  return {
    ...state, reservations,
    plannerState: { ...state.plannerState, savedPages: saved, ...(active ? {baseTemplate:active.baseTemplate,blocks:active.blocks} : {}) },
  };
}
