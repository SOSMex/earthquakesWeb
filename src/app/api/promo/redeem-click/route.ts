import { promoConfig } from '@/lib/promo/config';
import { promoRedeemClick } from '@/lib/promo/handler';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export function POST(request: Request) {
  return promoRedeemClick(request, { config: promoConfig() });
}
