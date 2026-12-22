// Booked space on a page, as the planner and the server both expect it: the same blocks, slots and
// signature app.js and studio-bridge.js produce, without their DOM.
export const contentBoxOf = (template, library) => (template?.design && library.designs?.[template.design]?.content) || [36, 100, 720, 744];

/** Studio reservations of one page as planner blocks. */
export function reservationBlocks(reservations, pageNumber) {
  return (reservations ?? []).filter((r) => r.pageNumber === pageNumber).map((r) => {
    const [x, y, w, h] = r.rect;
    return {
      id: 'studio-reservation-' + r.id, type: r.kind === 'editorial' ? 'custom' : 'ad',
      name: r.name || (r.kind === 'booked-ad' ? 'Booked advertisement' : 'Reserved space'),
      fieldKey: 'studio-reservation-' + r.id, rect: [x, y, x + w, y + h],
      ...(r.artworkPath ? { asset: reservationAsset(r), fit: 'contain' } : {}),
    };
  });
}
export const reservationAsset = (r) => 'assets/user-reservation-' + r.id + '.' + (r.artworkPath.split('.').pop() || 'png');

/** The page's blocks: current reservations first, then the planner's own pieces. */
export const pageBlocks = (reservations, pageNumber, previous = []) =>
  [...reservationBlocks(reservations, pageNumber), ...previous.filter((b) => !b.id.startsWith('studio-reservation-'))];

export function blockSlots(block, sharedFields = {}) {
  return [
    ...(block.background ? [{ id: block.id + '-background', role: 'piece', rect: [...block.rect], fit: 'contain', ...structuredClone(block.background) }] : []),
    {
      id: block.id, role: block.type === 'ad' ? 'ad' : 'piece', blockType: block.type, rect: [...block.rect], text: block.name,
      ...(block.asset ? { asset: block.asset, fit: block.fit || 'contain', focus: block.focus || { x: 0.5, y: 0.5 } } : {}),
      ...(block.previewAsset ? { previewAsset: block.previewAsset } : {}),
      ...(block.contentLayout ? { contentLayout: structuredClone(block.contentLayout) } : {}),
      ...(block.sectionInputs ? { sectionInputs: structuredClone(block.sectionInputs) } : {}),
      ...(block.source ? { source: structuredClone(block.source) } : {}), fields: structuredClone(sharedFields[block.fieldKey] || {}),
    },
    ...(block.artwork ? [{
      id: block.id + '-artwork', role: 'piece', rect: (() => { const { rect: [l, t, r, b] } = block.artwork, [x, y, right, base] = block.rect, w = right - x, h = base - y; return [x + l * w, y + t * h, x + r * w, y + b * h]; })(),
      asset: block.artwork.asset || block.artwork.defaultAsset, assetRoot: block.artwork.asset ? 'issue' : 'library', fit: 'contain',
    }] : []),
  ];
}

export const reservationSignature = (blocks, sharedFields, contentBox) => JSON.stringify({ blocks, sharedFields, contentBox });

/** Add blocks to a page that was composed around them, marked so the planner keeps its geometry. */
export function attachBlocks(template, blocks, sharedFields, library) {
  if (!blocks.length) { delete template.reservationLayout; return template; }
  const content = contentBoxOf(template, library), slots = blocks.flatMap((b) => blockSlots(b, sharedFields)), ids = new Set(slots.map((s) => s.id));
  template.slots = [...template.slots.filter((s) => !ids.has(s.id)), ...slots];
  template.reservationLayout = {
    signature: reservationSignature(blocks, sharedFields, content), contentBox: [...content], primary: [...content], regions: [],
    addedSlotIds: [...ids], originalBodyFlows: null,
  };
  return template;
}
