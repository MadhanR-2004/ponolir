import { connection } from 'next/server';
import type { ReactNode } from 'react';
import { Footer } from '@/components/Footer';
import { Header } from '@/components/Header';
import { getSite } from '@/lib/shop';

export default async function ShopLayout({ children }: { children: ReactNode }) {
  await connection(); // pages are made when someone visits, so the website can be built without the API
  const { menu, settings } = await getSite();
  return (
    <>
      <a href="#content" className="skip">
        Skip to the content
      </a>
      <Header menu={menu} name={settings.storeName} />
      <main id="content">{children}</main>
      <Footer settings={settings} year={new Date().getFullYear()} />
    </>
  );
}
