import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { Shell } from '@/admin/Shell';
import '@/styles/admin.css';

export const metadata: Metadata = { title: 'Admin', robots: { index: false, follow: false } };

export default function AdminLayout({ children }: { children: ReactNode }) {
  return <Shell>{children}</Shell>;
}
