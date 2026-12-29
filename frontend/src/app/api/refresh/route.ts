import { revalidateTag } from 'next/cache';
import { SHOP_TAG } from '@/lib/shop';

const api = process.env.PONOLIR_API_URL ?? 'http://127.0.0.1:8000';

/** The admin screens call this after saving, so visitors see the change at once instead of within a minute. */
export async function POST(request: Request): Promise<Response> {
  const cookie = request.headers.get('cookie') ?? '';
  const me = await fetch(`${api}/api/v1/account`, { headers: { cookie }, cache: 'no-store' });
  if (!me.ok || (await me.json()).role !== 'admin') return new Response(null, { status: 403 });
  revalidateTag(SHOP_TAG, { expire: 0 });
  return new Response(null, { status: 204 });
}
