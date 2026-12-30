type Block = { kind: 'h2' | 'p' | 'ul'; lines: string[] };

function blocksOf(text: string): Block[] {
  const out: Block[] = [];
  let open: Block | undefined;
  for (const line of text.replaceAll('\r\n', '\n').split('\n')) {
    if (!line.trim()) {
      open = undefined;
      continue;
    }
    const kind = line.startsWith('## ') ? 'h2' : line.startsWith('- ') ? 'ul' : 'p';
    const words = kind === 'h2' ? line.slice(3) : kind === 'ul' ? line.slice(2) : line;
    if (open?.kind === kind && kind !== 'h2') open.lines.push(words);
    else out.push((open = { kind, lines: [words] }));
  }
  return out;
}

/** Page text typed by the admin. An empty line starts a paragraph, "## " a heading and "- " a list. */
export function Prose({ text }: { text: string }) {
  return blocksOf(text).map(({ kind, lines }, i) => {
    if (kind === 'h2') return <h2 key={i}>{lines[0]}</h2>;
    if (kind === 'ul')
      return (
        <ul key={i}>
          {lines.map((l, n) => (
            <li key={n}>{l}</li>
          ))}
        </ul>
      );
    return (
      <p key={i} style={{ whiteSpace: 'pre-line' }}>
        {lines.join('\n')}
      </p>
    );
  });
}
