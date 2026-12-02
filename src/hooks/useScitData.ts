import { useEffect } from 'react';
import { fetchStormCells, filterCellsForStation } from '../lib/scitData';
import { pollWeatherFeed } from '../lib/weatherFeed';
import { useRadarStore } from '../store/radarStore';
import { useScitStore } from '../store/scitStore';

export function useScitData() {
  const stationId = useRadarStore((s) => s.station?.id);

  useEffect(() => {
    const { clearCells, setCells, markFailed } = useScitStore.getState();
    clearCells();
    if (!stationId) return;
    return pollWeatherFeed(3 * 60_000, fetchStormCells, (cells, at) => {
      setCells(filterCellsForStation(cells, stationId), at);
    }, markFailed);
  }, [stationId]);
}
