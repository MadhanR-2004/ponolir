import type { Metadata } from 'next';
import { Account } from '@/components/Account';

export const metadata: Metadata = { title: 'Your account', robots: { index: false } };

export default function AccountPage() {
  return (
    <div className="narrow">
      <h1>
        Your <em>account</em>
      </h1>
      <Account />
    </div>
  );
}
