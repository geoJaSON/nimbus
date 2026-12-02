import { useEffect, useRef } from 'react';
import { useRadarStore } from '../store/radarStore';
import { useSettingsStore } from '../store/settingsStore';
import { pollWeatherFeed } from '../lib/weatherFeed';
import { fetchScanTimestamps } from '../lib/wmsCapabilities';
import type { LoopFrame } from '../types';

// WSR-88D volume scans complete every ~5 min. Poll a bit faster so we usually
// catch a new scan within a couple of minutes of it being available.
const REFRESH_MS = 3 * 60 * 1000;

// Maps loopSpeed (1–10) to ms delay between frames
function speedToMs(speed: number): number {
  // speed 1 = 1400ms, speed 5 = 600ms, speed 10 = 150ms
  return Math.round(1500 - speed * 135);
}

function framesFromTimestamps(timestamps: Date[]): LoopFrame[] {
  return timestamps.map((t) => ({ timestamp: t, scanAngle: 0.5 }));
}

export function useRadarLoop() {
  const station = useRadarStore((s) => s.station);
  const productCode = useRadarStore((s) => s.productCode);
  const loopDepth = useSettingsStore((s) => s.loopDepth);
  const isLoopPlaying = useRadarStore((s) => s.isLoopPlaying);
  const loopSpeed = useRadarStore((s) => s.loopSpeed);
  const loopFrames = useRadarStore((s) => s.loopFrames);
  const stepFrame = useRadarStore((s) => s.stepFrame);
  const lastSource = useRef<string | null>(null);
  const stationId = station?.id;

  useEffect(() => {
    if (!stationId) return;
    const { setLoopFrames, refreshLoopFrames, setLoadingTiles, setScanTimesFailed } = useRadarStore.getState();
    const source = stationId + '|' + productCode;
    if (source !== lastSource.current) {
      lastSource.current = source;
      setLoopFrames([]);
      setScanTimesFailed(false);
    }
    setLoadingTiles(true);
    return pollWeatherFeed(
      REFRESH_MS,
      (signal) => fetchScanTimestamps(stationId, productCode, loopDepth, signal),
      (timestamps) => {
        refreshLoopFrames(framesFromTimestamps(timestamps));
        setScanTimesFailed(false);
        setLoadingTiles(false);
      },
      () => {
        setScanTimesFailed(true);
        setLoadingTiles(false);
      },
    );
  }, [stationId, productCode, loopDepth]);

  // Playback timer
  useEffect(() => {
    if (!isLoopPlaying || !loopFrames.length) return;
    const delay = speedToMs(loopSpeed);
    const id = setInterval(() => stepFrame(1), delay);
    return () => clearInterval(id);
  }, [isLoopPlaying, loopSpeed, loopFrames.length]);
}
