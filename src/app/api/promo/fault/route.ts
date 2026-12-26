import { promoConfig } from '@/lib/promo/config';
import { promoFault } from '@/lib/promo/handler';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export function POST(request: Request) {
  return promoFault(request, { config: promoConfig() });
}
