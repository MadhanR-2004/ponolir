import Link from 'next/link';

export function Crumbs({ items }: { items: { name: string; url?: string }[] }) {
  return (
    <nav className="crumbs" aria-label="You are here">
      <ol>
        <li>
          <Link href="/">Home</Link>
        </li>
        {items.map((i) => (
          <li key={i.name}>{i.url ? <Link href={i.url}>{i.name}</Link> : <span aria-current="page">{i.name}</span>}</li>
        ))}
      </ol>
    </nav>
  );
}
