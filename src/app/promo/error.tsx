'use client';

import { useEffect } from 'react';
import { reportPromoFault } from '@/lib/promo/fault';

export default function PromoErrorPage({ reset }: { reset: () => void }) {
  useEffect(() => { reportPromoFault('landing'); }, []);
  return (
    <main>
      <h1>No pudimos mostrar la promoción</h1>
      <button type="button" onClick={reset}>Volver a intentar</button>
    </main>
  );
}
