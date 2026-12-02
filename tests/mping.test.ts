import { expect, it, vi } from 'vitest';
import { invoke } from '@tauri-apps/api/core';
import { fetchMpingReports } from '../src/lib/mpingData';

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));

it('requests local reports from the desktop and interprets the OU response', async () => {
  vi.mocked(invoke).mockResolvedValue([{
    id: 31, geom: { type: 'Point', coordinates: [-97.4, 35.2] },
    obtime: '2026-12-02T12:00:00Z', category: 'Rain/Snow', description: 'Rain',
  }]);
  const [report] = await fetchMpingReports({ lat: 35.2, lon: -97.4 });
  expect(invoke).toHaveBeenCalledWith('fetch_mping_reports', {
    lat: 35.2, lon: -97.4,
  });
  expect(report).toMatchObject({ id: '31', category: 'RAIN', lat: 35.2, lon: -97.4 });
});
