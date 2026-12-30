import type { Metadata } from 'next';
import { EnquiryForm } from '@/components/EnquiryForm';
import { getProduct } from '@/lib/shop';

export const metadata: Metadata = { title: 'Book a call' };

interface Props {
  searchParams: Promise<{ piece?: string | string[] }>;
}

export default async function BookACall({ searchParams }: Props) {
  const { piece } = await searchParams;
  const product = typeof piece === 'string' && /^[a-z0-9-]{1,120}$/.test(piece) ? await getProduct(piece) : undefined;
  return (
    <div className="narrow">
      <h1>
        Book a <em>call</em>
      </h1>
      <p className="about">Tell us when to ring. We can help with sizes, a gift, or a piece made for you.</p>
      <EnquiryForm kind="call" message={product && `I would like to know more about ${product.name}.`} />
    </div>
  );
}
