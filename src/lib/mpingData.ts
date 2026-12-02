import { invoke } from '@tauri-apps/api/core';
import type { MpingReport, MpingCategory } from '../types';

interface MpingRecord {
  id: number;
  obtime: string;
  geom?: { type: string; coordinates: [number, number] };
  category: string;
  description: string;
}

export async function fetchMpingReports(station: { lat: number; lon: number }): Promise<MpingReport[]> {
  const rows = await invoke<MpingRecord[]>('fetch_mping_reports', { lat: station.lat, lon: station.lon });
  return rows.flatMap((row) => {
    if (row.geom?.type !== 'Point' || !Array.isArray(row.geom.coordinates)) return [];
    const [lon, lat] = row.geom.coordinates;
    const time = new Date(row.obtime);
    if (!Number.isFinite(lon) || !Number.isFinite(lat) || !Number.isFinite(time.getTime())) return [];
    const description = String(row.description ?? row.category ?? 'Report');
    const detected = classifyMping(description);
    return [{
      id: String(row.id), lat, lon, time, description,
      category: detected === 'OTHER' ? classifyMping(String(row.category ?? '')) : detected,
    }];
  });
}

function classifyMping(description: string): MpingCategory {
  const d = description.toLowerCase();
  if (d.includes('tornado') || d.includes('funnel')) return 'TORNADO';
  if (d.includes('hail')) return 'HAIL';
  if (d.includes('wind damage') || d.includes('downburst') || d.includes('gust')) return 'WIND';
  if (d.includes('flood')) return 'FLOOD';
  if (d.includes('mix') || d.includes('sleet') || d.includes('freezing')) return 'MIXED';
  if (d.includes('snow') || d.includes('graupel') || d.includes('blowing snow')) return 'SNOW';
  if (d.includes('rain') || d.includes('drizzle')) return 'RAIN';
  return 'OTHER';
}

export const MPING_COLORS: Record<MpingCategory, string> = {
  RAIN: '#4488ff',
  SNOW: '#ddeeff',
  MIXED: '#cc88ff',
  HAIL: '#00ee66',
  WIND: '#ff8800',
  TORNADO: '#ff2222',
  FLOOD: '#22aaff',
  OTHER: '#aaaaaa',
};
