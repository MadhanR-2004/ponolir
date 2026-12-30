import type { Metadata } from 'next';
import { Addresses } from '@/components/Addresses';

export const metadata: Metadata = { title: 'Your addresses', robots: { index: false } };

export default function AddressesPage() {
  return (
    <div className="narrow">
      <h1>
        Your <em>addresses</em>
      </h1>
      <Addresses />
    </div>
  );
}
