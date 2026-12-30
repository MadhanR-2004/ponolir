'use client';
import Link from 'next/link';
import { Head, Waiting } from '@/admin/ui';
import { useLoad } from '@/admin/useLoad';
import { listEnquiries, listProducts, orderCounts, sections } from '@/api/sdk.gen';

const count = async (call: Promise<{ data?: { total: number }; error?: unknown }>) => {
  const { data, error } = await call;
  if (!data) throw error;
  return data.total;
};

export default function AdminHome() {
  const { data, error } = useLoad(async () => {
    const [orders, enquiries, live, drafts, home] = await Promise.all([
      orderCounts(),
      count(listEnquiries({ query: { status: 'new', limit: 1 } })),
      count(listProducts({ query: { status: 'published', limit: 1 } })),
      count(listProducts({ query: { status: 'draft', limit: 1 } })),
      sections(),
    ]);
    if (!orders.data) throw orders.error;
    return { data: { toPack: orders.data.confirmed ?? 0, toSend: orders.data.packed ?? 0, enquiries, live, drafts, waiting: (home.data ?? []).filter((s) => s.draftContent).length } };
  });
  if (!data) return <Waiting error={error} />;
  const lines: [string, string][] = [
    [`${data.toPack} ${data.toPack === 1 ? 'order' : 'orders'} to pack`, '/admin/orders?status=confirmed'],
    [`${data.toSend} ${data.toSend === 1 ? 'order' : 'orders'} to send`, '/admin/orders?status=packed'],
    [data.enquiries === 1 ? '1 new call or message to answer' : `${data.enquiries} new calls and messages to answer`, '/admin/enquiries'],
    [`${data.live} products in the shop, and ${data.drafts} drafts`, '/admin/products'],
    [
      data.waiting
        ? `${data.waiting === 1 ? '1 homepage section has' : `${data.waiting} homepage sections have`} changes that visitors do not see yet`
        : 'The homepage is up to date',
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
