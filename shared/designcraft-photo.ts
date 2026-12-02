export function designCraftPhotoFields(caption: string, credit?: string, separator = " — ") {
  const name = credit?.trim() || "";
  if (!name) return { caption };
  const creditLine = /^(?:photos? (?:by|courtesy of)|photography by|courtesy of|(?:image|artwork|graphic|poster)s? (?:by|courtesy of|provided by)|credit:)\s/i.test(name)
    ? name
    : `Photo by ${name}`;
  return {
    caption: [caption, `Credit: ${name}`].filter(Boolean).join(separator),
    captionText: caption,
    credit: creditLine,
  };
}
