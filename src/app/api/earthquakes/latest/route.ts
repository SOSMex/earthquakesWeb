import { apiGuard, isValidSecret } from '@/utils';
import { invalidCatalogRequest, readCatalog } from '@/lib/catalog-adapter';

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const limit = searchParams.get('limit') || '10';
  const secret = searchParams.get('key') || '';
  const page = searchParams.get('page') || '1';

  if (!secret || !isValidSecret(secret)) return apiGuard();

  if (!/^\d+$/.test(limit) || !/^\d+$/.test(page) || Number(limit) < 1 || Number(limit) > 100
    || Number(page) < 1 || Number(page) > 2147483647) return invalidCatalogRequest();
  return readCatalog({ kind: 'latest', limit: Number(limit), page: Number(page) });
}
