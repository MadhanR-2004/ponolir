import type { Metadata } from 'next';
import { EnquiryForm } from '@/components/EnquiryForm';

export const metadata: Metadata = { title: 'Book a call' };

export default function BookACall() {
  return (
    <div className="narrow">
      <h1>
        Book a <em>call</em>
      </h1>
      <p className="about">Tell us when to ring. We can help with sizes, a gift, or a piece made for you.</p>
      <EnquiryForm kind="call" />
    </div>
  );
}
