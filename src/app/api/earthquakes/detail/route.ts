import { apiGuard, isValidSecret } from '@/utils';
import { invalidCatalogRequest, readCatalog } from '@/lib/catalog-adapter';

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const secret = searchParams.get('key') || '';
  const earthquakeId = searchParams.get('id') || '';

  if (!secret || !isValidSecret(secret)) return apiGuard();

  if (!earthquakeId || earthquakeId === '.' || earthquakeId === '..' || earthquakeId.includes('/')) {
    return invalidCatalogRequest();
  }
  return readCatalog('detail', encodeURIComponent(earthquakeId));
}
