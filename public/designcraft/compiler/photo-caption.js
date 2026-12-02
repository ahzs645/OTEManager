/** Fit the enabled credit and caption directly below the visible image. */
export function closePhotoText(photo, slots, size, record) {
  const [x, y, right, bottom] = photo.rect;
  const fittedHeight = photo.fit === 'contain' && size?.width > 0 && size?.height > 0
    ? Math.min(bottom - y, (right - x) * size.height / size.width)
    : bottom - y;
  let top = y + ((bottom - y) + fittedHeight) / 2 + 3;
  const value = slot => (slot.captionPart === 'credit' ? record?.credit : record?.captionText ?? record?.caption) ?? slot.text;
  const linked = slots.filter(slot => slot.role === 'caption' && slot.photoSlotId === photo.id && slot.enabled !== false && String(value(slot) ?? '').trim());
  linked.sort((a, b) => Number(b.captionPart === 'credit') - Number(a.captionPart === 'credit'));
  return linked.flatMap(slot => {
    const [left, oldTop, end, oldBottom] = slot.rect;
    const leading = slot.leading ?? slot.style?.leading ?? 10;
    const size = slot.fontSize ?? slot.style?.size ?? 8;
    const columns = Math.max(1, Math.floor((end - left) / (size * 0.6)));
    const lines = String(value(slot)).split('\n').reduce((sum, line) => sum + Math.max(1, Math.ceil(line.length / columns)), 0);
    const next = top + Math.min(oldBottom - oldTop, lines * leading + 2);
    if (next > 792) return [];
    const rect = [left, top, end, next];
    top = next + 1;
    return [[slot.id, rect]];
  });
}
