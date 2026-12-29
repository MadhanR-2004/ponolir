import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import '@/fonts/fonts.css';
import '@/styles/base.css';
import '@/styles/shop.css';

export const metadata: Metadata = {
  title: { default: 'Ponolir', template: '%s | Ponolir' },
  description: 'Fine jewellery, made one piece at a time. Bengaluru & Jaipur.',
};
export const viewport: Viewport = { themeColor: '#fbf8f5' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en-IN">
      <body>{children}</body>
    </html>
  );
}
