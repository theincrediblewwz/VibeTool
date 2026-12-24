// Deliberately small, text-only rendering subset. Never parse stored HTML,
// fetch remote images, or change the strings used for copy and editing.
const fence = /^ {0,3}```[^`]*$/;
const heading = /^ {0,3}(#{1,6})\s+(.+)/;
const bullet = /^(\s*)[-*+] +(?:\[([ xX])\] +)?(.+)/;
const emphasis = /(`[^`\n]+`|\*\*[^*\n]+\*\*)/;

export function spans(line) {
  return line.split(emphasis).map((text, i) => {
    if (i % 2 === 0) return { type: 'plain', text };
    if (text.startsWith('`')) return { type: 'code', text: text.slice(1, -1) };
    return { type: 'bold', text: text.slice(2, -2) };
  });
}

export function readingPages(pages) {
  let fenced = false, continued = false, formatted = false;
  const views = pages.map(page => {
    const blocks = [];
    const lines = page.split(/\r?\n/);
    if (lines.at(-1) === '') lines.pop();
    for (const line of lines) {
      const start = !continued;
      continued = false;
      if (start && fence.test(line) && (!fenced || line.trim() === '```')) {
        formatted = true;
        fenced = !fenced;
        if (fenced) blocks.push({ type: 'code', lines: [] });
        continue;
      }
      const previous = blocks.at(-1);
      if (fenced) {
        if (previous?.type === 'code') previous.lines.push(line);
        else blocks.push({ type: 'code', lines: [line] });
        continue;
      }
      const title = start && heading.exec(line);
      const item = start && bullet.exec(line);
      if (title) {
        formatted = true;
        blocks.push({ type: 'heading', level: title[1].length, text: title[2] });
      } else if (item) {
        formatted = true;
        const entry = { indent: Math.min(item[1].length, 8), check: item[2], text: item[3] };
        if (previous?.type === 'list') previous.items.push(entry);
        else blocks.push({ type: 'list', items: [entry] });
      } else if (line.trim()) {
        formatted ||= emphasis.test(line);
        if (previous?.type === 'paragraph') previous.lines.push(line);
        else blocks.push({ type: 'paragraph', lines: [line] });
      } else if (previous && previous.type !== 'space') blocks.push({ type: 'space' });
    }
    continued = !page.endsWith('\n');
    return blocks.filter(block => block.type !== 'space');
  });
  return formatted ? views : null;
}
