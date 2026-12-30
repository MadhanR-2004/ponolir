'use client';

type Change = (before: string, chosen: string, after: string) => [string, string, string];

/** Turns the whole lines of the selection into headings or list items, or back again. */
const lines = (mark: string): Change => (before, chosen, after) => {
  const from = before.lastIndexOf('\n') + 1;
  const to = after.indexOf('\n') < 0 ? after.length : after.indexOf('\n');
  const all = (before.slice(from) + chosen + after.slice(0, to)).split('\n');
  const on = all.every((l) => l.startsWith(mark));
  const next = all.map((l) => (on ? l.slice(mark.length) : mark + l.replace(/^(## |- )/, '')));
  return [before.slice(0, from), next.join('\n'), after.slice(to)];
};

const italic: Change = (before, chosen, after) => {
  if (before.endsWith('*') && after.startsWith('*')) return [before.slice(0, -1), chosen, after.slice(1)];
  if (chosen.includes('*')) return [before, chosen.replaceAll('*', ''), after];
  const [, start = '', words = '', end = ''] = /^(\s*)([\s\S]*?)(\s*)$/.exec(chosen) ?? [];
  return words ? [`${before}${start}*`, words, `*${end}${after}`] : [before, chosen, after];
};

const TOOLS: Record<'title' | 'page', [string, Change][]> = {
  title: [['Italic', italic]],
  page: [
    ['Heading', lines('## ')],
    ['List', lines('- ')],
  ],
};

/** Buttons that write the marks into the text box, so nobody has to remember them. */
export function TextTools({ box, kind, set }: { box: string; kind: 'title' | 'page'; set: (text: string) => void }) {
  function use(change: Change) {
    const area = document.getElementById(box) as HTMLTextAreaElement;
    const { value, selectionStart: from, selectionEnd: to } = area;
    const [before, chosen, after] = change(value.slice(0, from), value.slice(from, to), value.slice(to));
    set(before + chosen + after);
    requestAnimationFrame(() => {
      area.focus();
      area.setSelectionRange(before.length, before.length + chosen.length);
    });
  }
  return (
    <div className="move">
      {TOOLS[kind].map(([name, change]) => (
        <button
          key={name}
          type="button"
          className="btn outline small"
          onMouseDown={(e) => e.preventDefault()} // keeps the words selected
          onClick={() => use(change)}
        >
          {name === 'Italic' ? <em>{name}</em> : name}
        </button>
      ))}
    </div>
  );
}
