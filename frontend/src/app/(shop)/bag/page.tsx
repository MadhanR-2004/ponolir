import type { Metadata } from 'next';
import { Bag } from '@/components/Bag';

export const metadata: Metadata = { title: 'Your bag', robots: { index: false } };

export default function BagPage() {
  return (
    <div className="narrow roomy">
      <h1>
        Your <em>bag</em>
      </h1>
      <Bag />
    </div>
  );
}
