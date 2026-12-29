import { Sections } from '@/components/Sections';
import { getHomepage } from '@/lib/shop';

export default async function Home() {
  return <Sections sections={await getHomepage()} />;
}
