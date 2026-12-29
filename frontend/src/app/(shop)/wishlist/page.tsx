import type { Metadata } from 'next';
import { Wishlist } from '@/components/Wishlist';

export const metadata: Metadata = { title: 'Wishlist', robots: { index: false } };

export default function WishlistPage() {
  return (
    <>
      <section className="title-band">
        <div className="wrap">
          <h1>
            Your <em>wishlist</em>
          </h1>
        </div>
      </section>
      <section className="section tight bg-pearl">
        <div className="wrap">
          <Wishlist />
        </div>
      </section>
    </>
  );
}
