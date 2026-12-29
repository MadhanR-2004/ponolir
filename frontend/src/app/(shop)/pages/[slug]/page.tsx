import type { Metadata } from 'next';
import { Crumbs } from '@/components/Crumbs';
import { EnquiryForm } from '@/components/EnquiryForm';
import { Prose } from '@/components/Prose';
import { getPage } from '@/lib/shop';

interface Props {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const page = await getPage((await params).slug);
  return { title: page.title, description: page.body.slice(0, 160) };
}

export default async function ContentPage({ params }: Props) {
  const page = await getPage((await params).slug);
  return (
    <>
      <section className="title-band">
        <div className="wrap">
          <Crumbs items={[{ name: page.title }]} />
          <h1>{page.title}</h1>
        </div>
      </section>
      <div className="prose">
        <Prose text={page.body} />
        {page.slug === 'contact' && (
          <>
            <h2>Send us a message</h2>
            <EnquiryForm kind="general" />
          </>
        )}
      </div>
    </>
  );
}
