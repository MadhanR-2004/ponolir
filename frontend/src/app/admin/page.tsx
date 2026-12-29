'use client';
import Link from 'next/link';
import { Head, Waiting } from '@/admin/ui';
import { useLoad } from '@/admin/useLoad';
import { listEnquiries, listProducts, sections } from '@/api/sdk.gen';

const count = async (call: Promise<{ data?: { total: number }; error?: unknown }>) => {
  const { data, error } = await call;
  if (!data) throw error;
  return data.total;
};

export default function AdminHome() {
  const { data, error } = useLoad(async () => {
    const [enquiries, live, drafts, home] = await Promise.all([
      count(listEnquiries({ query: { status: 'new', limit: 1 } })),
      count(listProducts({ query: { status: 'published', limit: 1 } })),
      count(listProducts({ query: { status: 'draft', limit: 1 } })),
      sections(),
    ]);
    return { data: { enquiries, live, drafts, waiting: (home.data ?? []).filter((s) => s.draftContent).length } };
  });
  if (!data) return <Waiting error={error} />;
  const lines: [string, string][] = [
    [data.enquiries === 1 ? '1 new enquiry to answer' : `${data.enquiries} new enquiries to answer`, '/admin/enquiries'],
    [`${data.live} products in the shop, and ${data.drafts} drafts`, '/admin/products'],
    [
      data.waiting ? `${data.waiting} homepage changes waiting to be published` : 'The homepage is up to date',
      '/admin/homepage',
    ],
  ];
  return (
    <>
      <Head title="Today">
        <Link href="/admin/products/new" className="btn">
          Add product
        </Link>
      </Head>
      {lines.map(([text, url]) => (
        <section key={url} className="panel">
          <Link href={url} className="underlined">
            {text}
          </Link>
        </section>
      ))}
    </>
  );
}
