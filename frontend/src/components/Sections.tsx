import Link from 'next/link';
import type {
  Button,
  CategoryGridSection,
  CommitmentsSection,
  HeroSection,
  HomepageResponse,
  ImageBandSection,
  OccasionsSection,
  ProductCard as Product,
  StorySection,
  TickerSection,
} from '@/api/types.gen';
import { Fill, Photo } from './Photo';
import { ProductCard } from './ProductCard';
import { Rich, plain } from './Rich';

type Section = HomepageResponse[number];

/** Shows the sections in the order the admin arranged them. */
export function Sections({ sections }: { sections: Section[] }) {
  return sections.map((s, i) => <One key={s.id} s={s} first={i === 0} />);
}

function One({ s, first }: { s: Section; first: boolean }) {
  switch (s.type) {
    case 'hero':
      return <Hero s={s} first={first} />;
    case 'ticker':
      return <Ticker s={s} />;
    case 'category_grid':
      return <Categories s={s} />;
    case 'product_rail':
      return <Shelf {...s.content} products={s.products} badge={s.content.collectionId ? 'none' : 'new'} />;
    case 'offers':
      return <Shelf {...s.content} products={s.products} badge="offer" background={s.content.background ?? 'sandal'} />;
    case 'story':
      return <Story s={s} />;
    case 'image_band':
      return <Band s={s} />;
    case 'occasions':
      return <Occasions s={s} />;
    case 'commitments':
      return <Commitments s={s} />;
  }
}

function Head({ eyebrow, title, link }: { eyebrow?: string | null; title: string; link?: Button | null }) {
  return (
    <div className="section-head">
      <div>
        {eyebrow && <div className="label fade-drift">{eyebrow}</div>}
        <h2 className="fade-up">
          <Rich text={title} />
        </h2>
      </div>
      {link && (
        <Link href={link.url} className="label strong">
          {link.label} →
        </Link>
      )}
    </div>
  );
}

function Hero({ s: { content: c }, first }: { s: HeroSection; first: boolean }) {
  const Title = first ? 'h1' : 'h2';
  return (
    <section className="hero on-dark">
      <Fill image={c.image} sizes="100vw" first={first} />
      <div className="shade" />
      {!!c.topLine?.length && (
        <ul className="strip top">
          {c.topLine.map((t) => (
            <li key={t} className="label">
              {t}
            </li>
          ))}
        </ul>
      )}
      <div className="words">
        <div>
          {c.eyebrow && <span className="label eyebrow">{c.eyebrow}</span>}
          <Title>
            <Rich text={c.title} />
          </Title>
          {c.text && <p>{c.text}</p>}
          <div className="actions">
            {c.primary && (
              <Link href={c.primary.url} className="btn white">
                {c.primary.label}
              </Link>
            )}
            {c.secondary && (
              <Link href={c.secondary.url} className="label underlined">
                {c.secondary.label} →
              </Link>
            )}
          </div>
        </div>
      </div>
      {c.card && (
        <Link href={c.card.url} className="making">
          <Photo image={c.card.image} sizes="80px" alt="">
            <span className="play">
              <svg width="10" height="12" viewBox="0 0 12 14" aria-hidden="true">
                <path d="M0 0 12 7 0 14Z" fill="#3a3137" />
              </svg>
            </span>
          </Photo>
          <div>
            <div className="label">{c.card.title}</div>
            <div className="serif">{c.card.length}</div>
          </div>
        </Link>
      )}
      {!!c.bottomLine?.length && (
        <div className="strip bottom">
          <ul>
            {c.bottomLine.map((t) => (
              <li key={t} className="label">
                {t}
              </li>
            ))}
          </ul>
          <span className="label scroll" aria-hidden="true">
            Scroll{' '}
            <svg width="40" height="12" viewBox="0 0 40 12" fill="none" stroke="#fff">
              <path d="M0 6h34M28 2l6 4-6 4" />
            </svg>
          </span>
        </div>
      )}
    </section>
  );
}

function Ticker({ s: { content: c } }: { s: TickerSection }) {
  // Repeated until it is wider than any screen, then doubled so the loop has no visible jump.
  const times = Math.max(1, Math.ceil(12 / c.items.length));
  const row = Array.from({ length: times }, () => c.items).flat();
  return (
    <section className={`ticker ${c.dark ? 'dark' : `bg-${c.background ?? 'pearl'}`}`} aria-label={[...new Set(c.items)].join(', ')}>
      <div aria-hidden="true">
        {[0, 1].map((n) => (
          <ul key={n}>
            {row.map((t, i) => (
              <li key={i}>{t}</li>
            ))}
          </ul>
        ))}
      </div>
    </section>
  );
}

function Categories({ s: { content: c, categories } }: { s: CategoryGridSection }) {
  return (
    <section className={`section tight bg-${c.background ?? 'sage'}`}>
      <div className="wrap">
        <Head {...c} />
        <div className="grid">
          {categories.map((x) => (
            <Link key={x.id} href={`/shop/${x.path}`} className="card big">
              <Photo image={x.image} sizes="(max-width: 900px) 63vw, 390px" alt="" className="drift" />
              <div className="text">
                <div className="name">{x.name}</div>
                <div className="label">
                  {x.productCount} {x.productCount === 1 ? 'piece' : 'pieces'}
                </div>
              </div>
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}

interface ShelfProps {
  eyebrow?: string | null;
  title: string;
  link?: Button | null;
  note?: string | null;
  background?: string;
  products: Product[];
  badge: 'new' | 'offer' | 'none';
}

function Shelf({ background = 'pearl', products, badge, note, ...head }: ShelfProps) {
  return (
    <section className={`section bg-${background}`}>
      <div className="wrap">
        <Head {...head} />
        <div className="grid">
          {products.map((p) => (
            <div key={p.id} className="step">
              <ProductCard product={p} badge={badge} />
            </div>
          ))}
        </div>
        {note && <p className="fine-print">{note}</p>}
      </div>
    </section>
  );
}

function Story({ s: { content: c } }: { s: StorySection }) {
  const photos = c.images ?? [];
  return (
    <section className={`section roomy bg-${c.background ?? 'blush'}`}>
      <div className={`wrap story ${photos.length ? 'split' : ''}`}>
        {photos.length > 0 && (
          <div className="pair">
            {photos.map((p) => (
              <Photo key={p.key} image={p} sizes="(max-width: 900px) 60vw, 360px" />
            ))}
          </div>
        )}
        <div>
          {c.eyebrow && <div className="label fade-drift">{c.eyebrow}</div>}
          <h2 className="headline">
            <Rich text={c.title} />
          </h2>
          <div className="rule" />
          {c.text && <p className="fade-up">{c.text}</p>}
          {c.link && (
            <Link href={c.link.url} className="label strong underlined">
              {c.link.label} →
            </Link>
          )}
        </div>
      </div>
    </section>
  );
}

function Band({ s: { content: c } }: { s: ImageBandSection }) {
  return (
    <section className="band drift">
      <Fill image={c.image} sizes="125vw" />
      <div className="shade" />
      <div>
        {c.eyebrow && <div className="label">{c.eyebrow}</div>}
        <h2 className="headline">
          <Rich text={c.title} />
        </h2>
      </div>
    </section>
  );
}

function Occasions({ s: { content: c } }: { s: OccasionsSection }) {
  return (
    <section className={`section bg-${c.background ?? 'pearl'}`}>
      <div className="wrap">
        <Head eyebrow={c.eyebrow} title={c.title} />
        <div className="moments">
          {c.tiles.map((t) => (
            <Link key={t.occasion} href={`/shop?occasion=${t.occasion}`} className="photo drift on-dark">
              <Fill image={t.image} sizes="(max-width: 900px) 125vw, 540px" alt="" />
              <div className="shade" />
              <div className="words">
                <em>{t.title}</em>
                <div className="label">{t.linkLabel} →</div>
              </div>
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}

function Commitments({ s: { content: c } }: { s: CommitmentsSection }) {
  return (
    <section className={`section roomy bg-${c.background ?? 'sage'}`}>
      <div className={`wrap commit ${c.image ? 'split' : ''}`}>
        {c.image && <Photo image={c.image} sizes="(max-width: 900px) 125vw, 765px" className="drift" />}
        <div>
          {c.eyebrow && <div className="label fade-drift">{c.eyebrow}</div>}
          <h2 className="headline">
            <Rich text={c.title} />
          </h2>
          <div className="rule" />
          {c.text && <p className="intro fade-up">{c.text}</p>}
          <ol>
            {c.items.map((x, i) => (
              <li key={x.title} className="fade-up">
                <span className="number" aria-hidden="true">
                  {String(i + 1).padStart(2, '0')}
                </span>
                <div>
                  <h3>{plain(x.title)}</h3>
                  <p>{x.text}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}
