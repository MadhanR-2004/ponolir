import type { Metadata } from 'next';
import Link from 'next/link';
import { Orders } from '@/components/Orders';

export const metadata: Metadata = { title: 'Your orders', robots: { index: false } };

export default function OrdersPage() {
  return (
    <div className="narrow order">
      <Link href="/account" className="back underlined">
        Your account
      </Link>
      <h1>
        Your <em>orders</em>
      </h1>
      <Orders />
    </div>
  );
}
