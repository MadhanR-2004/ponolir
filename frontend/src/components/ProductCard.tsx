import Link from 'next/link';
import type { ProductCard as Product } from '@/api/types.gen';
import { metalName } from '@/lib/format';
import { Photo } from './Photo';
import { Price } from './Price';

const SIZES = '(max-width: 900px) 50vw, (max-width: 1440px) 23vw, 312px';

interface Props {
  product: Product;
  badge?: 'new' | 'offer' | 'none';
  soon?: boolean;
}

/** `badge` says which label the shelf shows: "New" on new arrivals, "20% off" on offers. */
export function ProductCard({ product: p, badge = 'offer', soon }: Props) {
  return (
    <Link href={`/products/${p.slug}`} className="card">
      <Photo image={p.image} sizes={SIZES} alt={p.image?.alt || p.name} soon={soon}>
        {badge === 'new' && p.isNewArrival && <span className="badge">New</span>}
        {badge === 'offer' && p.offerPercent && <span className="badge offer">{p.offerPercent}% off</span>}
      </Photo>
      <div className="text">
        <div className="name">{p.name}</div>
        <div className="label">
          {metalName(p.metal, p.purity)}
          {p.size && ` · Size ${p.size}`}
        </div>
        <Price price={p.pricePaise} before={p.listPricePaise} percent={p.offerPercent} from={p.hasMorePrices} />
      </div>
    </Link>
  );
}
