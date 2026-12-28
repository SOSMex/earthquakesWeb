import { EarthquakeProps } from '@/components/widgets';
import {
  getEarthquakeDetail,
  getEarthquakesData,
  parseEarthquakes,
} from '@/services';

export async function loadRecentEarthquakes(limit = 25): Promise<EarthquakeProps[]> {
  const response = await getEarthquakesData(limit, 1);
  const rows = response?.data;
  if (!Array.isArray(rows)) throw new Error('catalog_unavailable');
  const parsed = parseEarthquakes(rows);
  if (rows.length !== parsed.length) throw new Error('catalog_unavailable');
  return parsed;
}

export async function loadEarthquakeByPublicId(id: string): Promise<EarthquakeProps | null> {
  const decoded = decodeURIComponent(id);
  const detail = await getEarthquakeDetail(decoded);
  const detailRow = detail?.data && typeof detail.data === 'object' ? detail.data : null;
  const parsedDetail = parseEarthquakes(detailRow ? [detailRow] : []);

  if (parsedDetail[0]) {
    return { ...parsedDetail[0], id: decoded };
  }

  if (detail?.data !== null) throw new Error('catalog_unavailable');
  const latest = await loadRecentEarthquakes(50);
  return latest.find((earthquake) => earthquake.id === decoded) ?? null;
}
