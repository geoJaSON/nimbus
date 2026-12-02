import { useEffect } from 'react';
import { useAlertStore } from '../store/alertStore';
import { fetchActiveAlerts } from '../lib/alertParsing';
import { applyZoneBoundaries, loadZoneBoundaries, type ZoneCache } from '../lib/alertZones';

const POLL_INTERVAL_MS = 60_000;

export function useAlertPolling() {
  useEffect(() => {
    const cache: ZoneCache = new Map();
    const { setAlerts, expireAlerts, markUnavailable } = useAlertStore.getState();
    let request: AbortController | null = null;

    async function poll() {
      request?.abort();
      const controller = new AbortController();
      request = controller;
      const { signal } = controller;
      expireAlerts();
      const timeout = setTimeout(() => {
        if (signal.aborted) return;
        controller.abort();
        markUnavailable();
      }, 30_000);

      try {
        const alerts = await fetchActiveAlerts(signal);
        if (signal.aborted) return;
        const fetchedAt = new Date();
        const publish = () => setAlerts(applyZoneBoundaries(alerts, cache), fetchedAt);
        publish();
        clearTimeout(timeout);
        await loadZoneBoundaries(alerts, cache, signal, publish);
      } catch {
        if (!signal.aborted) markUnavailable();
      } finally {
        clearTimeout(timeout);
      }
    }

    void poll();
    const interval = setInterval(poll, POLL_INTERVAL_MS);
    return () => {
      clearInterval(interval);
      request?.abort();
    };
  }, []);
}
