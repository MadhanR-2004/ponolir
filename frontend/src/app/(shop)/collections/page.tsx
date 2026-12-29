import type { Metadata } from 'next';
import Link from 'next/link';
import { Crumbs } from '@/components/Crumbs';
import { Fill } from '@/components/Photo';
import { getCollections } from '@/lib/shop';

export const metadata: Metadata = { title: 'Collections' };

export default async function Collections() {
  const collections = await getCollections();
  return (
    <>
      <section className="title-band">
        <div className="wrap">
          <Crumbs items={[{ name: 'Collections' }]} />
          <h1>Collections</h1>
        </div>
      </section>
      <section className="section tight bg-pearl">
        <div className="wrap collections">
          {collections.length === 0 && <p>New collections are on their way.</p>}
          {collections.map((c, i) => (
            <article key={c.slug} className="split">
              <Link href={`/collections/${c.slug}`} className="photo drift" tabIndex={-1} aria-hidden="true">
                <Fill image={c.image} sizes="(max-width: 900px) 125vw, 765px" alt="" soon={i === 0} />
              </Link>
              <div>
                <h2>{c.name}</h2>
                <div className="rule" />
                {c.description && <p>{c.description}</p>}
                <Link href={`/collections/${c.slug}`} className="label strong underlined">
                  See the collection<span className="hidden-text">: {c.name}</span> →
                </Link>
              </div>
            </article>
          ))}
        </div>
      </section>
    </>
  );
}
