import { artwork, dimensions, mainTypes } from '../server/artwork.js';

export function galleryIndex(records, tagGroups = []) {
  const groups = Object.fromEntries(tagGroups.map(g => [g.name, g.tags]));
  const types = [...new Set([...mainTypes, ...Object.keys(groups)])]
    .filter(name => !dimensions.includes(name) && name !== '其他');
  const items = records.filter(r => r.kind === 'resource').map(r => artwork(r, groups, types)).filter(Boolean)
    .sort((a, b) => b.record.updatedAt.localeCompare(a.record.updatedAt));
  const counts = new Map([...types, '其他'].map(t => [t, 0]));
  const used = new Set();
  for (const item of items) {
    for (const t of item.types) counts.set(t, counts.get(t) + 1);
    for (const tag of item.tags) used.add(tag);
  }
  // A stable order under filtering keeps each button in place. Empty and
  // less common types stay available in the overflow menu.
  const populated = types.filter(t => counts.get(t)).sort((a, b) => counts.get(b) - counts.get(a));
  const primary = (populated.length ? populated : mainTypes).slice(0, 6);
  const extra = [...counts.keys()].filter(t => !primary.includes(t));
  const known = new Set(tagGroups.flatMap(g => g.tags));
  const otherTags = [...used].filter(t => !known.has(t));
  return { items, counts, primary, extra, used, otherTags, stages: groups.进度 ?? [] };
}
