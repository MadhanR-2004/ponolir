import type { Metadata } from 'next';
import { Checkout } from '@/components/Checkout';

export const metadata: Metadata = { title: 'Checkout', robots: { index: false } };

export default function CheckoutPage() {
  return (
    <div className="narrow roomy">
      <h1>
        Check<em>out</em>
      </h1>
      <Checkout />
    </div>
  );
}
