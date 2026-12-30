import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import '@/fonts/fonts.css';
import '@/styles/base.css';
import '@/styles/shop.css';

export const metadata: Metadata = {
  title: { default: 'Ponolir', template: '%s | Ponolir' },
  description: 'Anti-tarnish jewellery in 316 stainless steel. Chennai.',
};
export const viewport: Viewport = { themeColor: '#fbf8f5' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en-IN">
      <body>{children}</body>
    </html>
  );
}
