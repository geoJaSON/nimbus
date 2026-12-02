import { useEffect, useState } from 'react';

export function useScanAge(scanTime: Date | null): number | null {
  const [, tick] = useState(0);
  const hasScan = scanTime !== null;
  useEffect(() => {
    if (!hasScan) return;
    const timer = setInterval(() => tick((n) => n + 1), 30_000);
    return () => clearInterval(timer);
  }, [hasScan]);
  return scanTime ? Math.max(0, Math.floor((Date.now() - scanTime.getTime()) / 60_000)) : null;
}
