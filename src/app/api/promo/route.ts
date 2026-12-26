import { promoConfig } from '@/lib/promo/config';
import { promoGet, promoPost } from '@/lib/promo/handler';

// RFC-050. Node runtime: the handlers use node:crypto and keep the service key server-side.
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export function GET(request: Request) {
  return promoGet(request, { config: promoConfig() });
}

export function POST(request: Request) {
  return promoPost(request, { config: promoConfig() });
}
