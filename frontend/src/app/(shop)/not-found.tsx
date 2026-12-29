import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="narrow">
      <h1>
        We could not find <em>that page</em>
      </h1>
      <p className="about">The piece may no longer be on show, or the address may be wrong.</p>
      <Link href="/shop" className="btn">
        See all pieces
      </Link>
    </div>
  );
}
