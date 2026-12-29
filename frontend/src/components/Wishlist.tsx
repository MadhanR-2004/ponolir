'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { wishlist } from '@/api/sdk.gen';
import type { ProductCard as Product } from '@/api/types.gen';
import { setSaved, useSaved } from '@/lib/saved';
import { useSession } from '@/lib/session';
import { ProductCard } from './ProductCard';

export function Wishlist() {
  const ids = useSaved();
  const user = useSession();
  const router = useRouter();
  const [found, setFound] = useState<Product[]>();
  const [failed, setFailed] = useState(false);
  const known = new Map(found?.map((p) => [p.id, p]));
  const missing = ids.some((id) => !known.has(id)) ? ids.join() : '';

  useEffect(() => {
    if (user === null) router.replace('/sign-in?next=/wishlist');
  }, [user, router]);

  useEffect(() => {
    if (!user || !missing) return;
    let current = true;
    void wishlist().then(({ data: items }) => {
      if (!current) return;
      if (items) setFound(items);
      else setFailed(true);
    });
    return () => void (current = false);
    // `missing` changes only when a piece is not loaded yet, so removing one needs no new load
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, missing]);

  if (failed) return <p role="alert">Your wishlist could not be loaded. Please refresh the page.</p>;
  if (!user || (ids.length > 0 && !found)) return <p role="status">Loading your pieces</p>;
  const shown = ids.flatMap((id) => known.get(id) ?? []);
  if (shown.length === 0)
    return (
      <div className="empty">
        <h2>Nothing saved yet</h2>
        <p>Press Save on a piece you like and it will wait for you here.</p>
        <Link href="/shop" className="btn">
          See all pieces
        </Link>
      </div>
    );
  return (
    <div className="grid">
      {shown.map((p) => (
        <div key={p.id} className="saved-item">
          <ProductCard product={p} />
          <button className="link-button" onClick={() => setSaved(p.id, false)}>
            Remove<span className="hidden-text"> {p.name}</span>
          </button>
        </div>
      ))}
    </div>
  );
}
