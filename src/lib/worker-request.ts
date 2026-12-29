/* global globalThis */
import { connection } from 'next/server';
import type { Catalog } from '../../worker/catalog';

// Installed by the Workers entry point. The getter returns only this request's reader.
export function currentCatalog(): Catalog | undefined {
  return (globalThis as typeof globalThis & { sismosCatalog?: Catalog }).sismosCatalog;
}

export async function requestCatalog() {
  const catalog = currentCatalog();
  // Opt out of prerendering only in the Workers build. Never seed ISR from a
  // build without an origin. Keep the normal Vercel build's revalidation policy.
  if (catalog || process.env.SISMOS_WORKER_BUILD === '1') await connection();
  return catalog;
}
