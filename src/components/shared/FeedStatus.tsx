import { useAlertStore } from '../../store/alertStore';
import { useMcdStore } from '../../store/mcdStore';
import { useMpingStore } from '../../store/mpingStore';
import { useRadarStore } from '../../store/radarStore';
import { useScitStore } from '../../store/scitStore';
import { useSpcStore } from '../../store/spcStore';

function FeedWarning({ name, failed, updated }: { name: string; failed: boolean; updated: Date | null }) {
  if (!failed) return null;
  return (
    <span>
      {name} {updated ? 'stale · last updated ' + updated.toISOString().slice(11, 16) + 'Z' : 'unavailable'}
    </span>
  );
}

export function FeedStatus() {
  const radarFailed = useRadarStore((s) => s.scanTimesFailed);
  const alertsFailed = useAlertStore((s) => s.unavailable);
  const alertsUpdated = useAlertStore((s) => s.lastFetched);
  const cellsFailed = useScitStore((s) => s.failed);
  const cellsUpdated = useScitStore((s) => s.fetchedAt);
  const outlookFailed = useSpcStore((s) => s.outlookFailed);
  const outlookUpdated = useSpcStore((s) => s.outlookFetchedAt);
  const lsrFailed = useSpcStore((s) => s.lsrFailed);
  const lsrUpdated = useSpcStore((s) => s.lsrFetchedAt);
  const mcdFailed = useMcdStore((s) => s.failed);
  const mcdUpdated = useMcdStore((s) => s.fetchedAt);
  const mpingFailed = useMpingStore((s) => s.failed);
  const mpingUpdated = useMpingStore((s) => s.fetchedAt);

  return (
    <div role="status" className="flex flex-wrap gap-x-4 bg-terminal px-4 text-xs text-amber">
      {radarFailed && <span>Radar scan times unavailable</span>}
      <FeedWarning name="NWS alerts" failed={alertsFailed} updated={alertsUpdated} />
      <FeedWarning name="Storm cells" failed={cellsFailed} updated={cellsUpdated} />
      <FeedWarning name="SPC outlook" failed={outlookFailed} updated={outlookUpdated} />
      <FeedWarning name="Storm reports" failed={lsrFailed} updated={lsrUpdated} />
      <FeedWarning name="Mesoscale discussions" failed={mcdFailed} updated={mcdUpdated} />
      <FeedWarning name="mPING" failed={mpingFailed} updated={mpingUpdated} />
    </div>
  );
}
