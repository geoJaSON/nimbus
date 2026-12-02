import { useEffect } from 'react';
import { fetchActiveMcds } from '../lib/mcdParsing';
import { pollWeatherFeed } from '../lib/weatherFeed';
import { useMcdStore } from '../store/mcdStore';

export function useMcdData() {
  const mcds = useMcdStore((s) => s.mcds);
  useEffect(() => {
    const deadlines = mcds.flatMap((mcd) => mcd.expires ? [mcd.expires.getTime()] : []);
    if (!deadlines.length) return;
    const timer = setTimeout(() => {
      useMcdStore.setState((s) => ({
        mcds: s.mcds.filter((mcd) => !mcd.expires || mcd.expires.getTime() > Date.now()),
      }));
    }, Math.max(0, Math.min(...deadlines) - Date.now()));
    return () => clearTimeout(timer);
  }, [mcds]);

  useEffect(() => {
    const { setMcds, markFailed } = useMcdStore.getState();
    return pollWeatherFeed(5 * 60_000, fetchActiveMcds, setMcds, markFailed);
  }, []);
}
