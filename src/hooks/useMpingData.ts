import { useEffect } from 'react';
import { invoke, isTauri } from '@tauri-apps/api/core';
import { useRadarStore } from '../store/radarStore';
import { useMpingStore } from '../store/mpingStore';
import { pollWeatherFeed } from '../lib/weatherFeed';
import { fetchMpingReports } from '../lib/mpingData';

const REFRESH_MS = 2 * 60 * 1000;

export function useMpingData() {
  const station = useRadarStore((s) => s.station);
  const enabled = useMpingStore((s) => s.enabled);

  useEffect(() => {
    if (!isTauri()) return;
    let active = true;
    invoke<boolean>('mping_enabled')
      .then((enabled) => { if (active) useMpingStore.getState().setEnabled(enabled); })
      .catch(() => { if (active) useMpingStore.getState().markFailed(); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    const { clearReports, setReports, markFailed } = useMpingStore.getState();
    clearReports();
    if (!enabled || !station) return;
    return pollWeatherFeed(REFRESH_MS, () => fetchMpingReports(station), setReports, markFailed);
  }, [station, enabled]);
}
