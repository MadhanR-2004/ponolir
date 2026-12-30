import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { OrderView } from '@/components/Orders';

export const metadata: Metadata = { title: 'Your order', robots: { index: false } };

export default async function OrderPage({ params }: { params: Promise<{ number: string }> }) {
  const { number } = await params;
  if (!/^PON-\d{6,12}$/.test(number)) notFound();
  return (
    <div className="narrow roomy order">
      <Link href="/account/orders" className="back underlined">
        All your orders
      </Link>
      <h1>
        Order <em>{number}</em>
      </h1>
      <Suspense>
        <OrderView number={number} />
      </Suspense>
    </div>
  );
}
