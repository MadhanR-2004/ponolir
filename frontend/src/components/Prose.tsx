/** Page text typed by the admin. An empty line starts a paragraph, "## " a heading and "- " a list. */
export function Prose({ text }: { text: string }) {
  const blocks = text.replaceAll('\r\n', '\n').split(/\n{2,}/).filter((b) => b.trim());
  return blocks.map((block, i) => {
    if (block.startsWith('## ')) return <h2 key={i}>{block.slice(3)}</h2>;
    const lines = block.split('\n');
    if (lines.every((l) => l.startsWith('- ')))
      return (
        <ul key={i}>
          {lines.map((l) => (
            <li key={l}>{l.slice(2)}</li>
          ))}
        </ul>
      );
    return (
      <p key={i} style={{ whiteSpace: 'pre-line' }}>
        {block}
      </p>
    );
  });
}
