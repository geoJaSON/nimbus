import { useEffect } from 'react';
import { fetchLsrs } from '../lib/lsrParsing';
import { pollWeatherFeed } from '../lib/weatherFeed';
import { useRadarStore } from '../store/radarStore';
import { useSettingsStore } from '../store/settingsStore';
import { useSpcStore } from '../store/spcStore';
import { useLsrFilters } from './useLsrQuery';

export function useLsrFetch() {
  const stationId = useRadarStore((s) => s.station?.id);
  const home = useSettingsStore((s) => s.homeLocation);

  useEffect(() => {
    const { setLsrs, markLsrsFailed } = useSpcStore.getState();
    const { tick } = useLsrFilters.getState();
    tick();
    const timer = setInterval(tick, 30_000);
    const stopPolling = pollWeatherFeed(10 * 60_000, fetchLsrs, setLsrs, markLsrsFailed);
    return () => { clearInterval(timer); stopPolling(); };
  }, []);

  useEffect(() => {
    const { filters, selectBin, changeFilters } = useLsrFilters.getState();
    if (filters.anchor === 'home' && !home) {
      changeFilters({ anchor: 'station', radiusMiles: null });
    } else {
      selectBin(null);
    }
    useSpcStore.getState().selectLsr(null);
  }, [stationId, home]);
}
