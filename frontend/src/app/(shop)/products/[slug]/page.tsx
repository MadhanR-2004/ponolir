import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { BuyBox } from '@/components/BuyBox';
import { Crumbs } from '@/components/Crumbs';
import { Gallery } from '@/components/Gallery';
import { Photo } from '@/components/Photo';
import { ProductCard } from '@/components/ProductCard';
import { metalName } from '@/lib/format';
import { getProduct, getSite } from '@/lib/shop';

interface Props {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const p = await getProduct((await params).slug);
  return {
    title: p.name,
    description: p.shortDescription ?? p.description?.slice(0, 160),
    openGraph: p.image ? { images: [p.image.url] } : undefined,
  };
}

const grams = (g: string | null) => g && `${Number(g).toLocaleString('en-IN')} g`;

function Fold({ title, open, children }: { title: string; open?: boolean; children: ReactNode }) {
  return (
    <details className="fold" open={open}>
      <summary>{title}</summary>
      <div>{children}</div>
    </details>
  );
}

/** The last word of the name is in italics, as in the design. */
function Name({ text }: { text: string }) {
  const cut = text.lastIndexOf(' ') + 1;
  return cut ? (
    <>
      {text.slice(0, cut)}
      <em>{text.slice(cut)}</em>
    </>
  ) : (
    text
  );
}

export default async function Product({ params }: Props) {
  const [p, { settings }] = await Promise.all([getProduct((await params).slug), getSite()]);
  const photos = p.images.filter((i) => i.role === 'gallery');
  const worn = p.images.find((i) => i.role === 'worn');
  const [wornLabel, wornText] = (worn?.caption ?? '').split('\n');
  const [wornMain, ...wornRest] = (wornText || wornLabel || '').split(' · ');
  const facts = [
    ['Metal', metalName(p.metal, p.purity)],
    ['Colour', p.metalColour],
    ['Gross weight', grams(p.grossWeightG)],
    ['Net weight', grams(p.netWeightG)],
  ].filter(([, value]) => value);

  return (
    <>
      <div className="product-crumbs">
        <Crumbs items={[...p.breadcrumb.map((c) => ({ name: c.name, url: `/shop/${c.path}` })), { name: p.name }]} />
      </div>
      <section className="product">
        <Gallery key={p.id} images={photos} name={p.name} />
        <div className="info">
          <div className="label">{p.breadcrumb.map((c) => c.name).join(' · ')}</div>
          <h1>
            <Name text={p.name} />
          </h1>
          <BuyBox key={p.id} product={p}>
            {settings.priceNote && p.pricePaise !== null && <div className="label">{settings.priceNote}</div>}
            {p.shortDescription && <p className="lead">{p.shortDescription}</p>}
          </BuyBox>
          {settings.trustLine.length > 0 && (
            <ul className="trust">
              {settings.trustLine.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
          )}
          {p.description && <Fold title="Description">{p.description}</Fold>}
          <Fold title="Materials & weight">
            <dl>
              {facts.map(([name, value]) => (
                <div key={name} style={{ display: 'contents' }}>
                  <dt>{name}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
          </Fold>
          {p.careNotes && (
            <Fold title="Care" open>
              {p.careNotes}
            </Fold>
          )}
          {settings.shippingText && <Fold title="Shipping & returns">{settings.shippingText}</Fold>}
        </div>
      </section>

      {worn && (
        <section className="section tight bg-blush worn">
          <div className="wrap">
            <div className="label fade-up">Worn &amp; to scale</div>
            <Photo image={worn} sizes="(max-width: 1440px) 115vw, 1520px" className="drift">
              <div className="shade" />
              {wornLabel && (
                <div className="words">
                  {wornText && <div className="label">{wornLabel}</div>}
                  <div className="serif">
                    <em>{wornMain}</em>
                    {wornRest.length > 0 && ` · ${wornRest.join(' · ')}`}
                  </div>
                </div>
              )}
            </Photo>
          </div>
        </section>
      )}

      {p.related.length > 0 && (
        <section className="section tight bg-sage related">
          <div className="wrap">
            <h2 className="fade-up">
              You may also <em>like</em>
            </h2>
            <div className="grid">
              {p.related.map((r) => (
                <ProductCard key={r.id} product={r} badge="none" />
              ))}
            </div>
          </div>
        </section>
      )}
    </>
  );
}
