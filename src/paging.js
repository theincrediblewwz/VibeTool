// Linked items always open on the page containing the selection.
export function pageOf(items, selected, size = 30, requested = 0) {
  const position = items.indexOf(selected);
  const last = Math.max(0, Math.ceil(items.length / size) - 1);
  const index = position >= 0 ? Math.floor(position / size) : Math.max(0, Math.min(last, requested));
  const start = index * size;
  return { rows: items.slice(start, start + size), pager: { total: items.length, size, index } };
}

// Prefer paragraph boundaries. Keep every character, including the newline, so
// an explanation can be reconstructed verbatim across pages.
export function textPages(text = '') {
  if (text.length <= 1200 && text.split('\n', 29).length <= 28) return [text];
  const pages = [];
  const segments = new Intl.Segmenter().segment(text);
  let start = 0, lines = 0, lastBreak = 0;
  for (const { segment, index } of segments) {
    if (segment.endsWith('\n')) {
      lastBreak = index + segment.length;
      lines++;
    }
    const end = index + segment.length;
    if (end - start < 1200 && lines < 28) continue;
    const next = lastBreak - start >= 600 || lines >= 28 ? lastBreak : end;
    pages.push(text.slice(start, next));
    start = next;
    lines = 0;
  }
  if (start < text.length) pages.push(text.slice(start));
  return pages;
}
