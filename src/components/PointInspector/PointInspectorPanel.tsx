import { useMemo, type ReactNode } from 'react';
import { useLsrFilters } from '../../hooks/useLsrQuery';
import { useAlertStore } from '../../store/alertStore';
import { useSpcStore } from '../../store/spcStore';
import { usePointInspectorStore } from '../../store/pointInspectorStore';
import { useSettingsStore } from '../../store/settingsStore';
import { useUIStore } from '../../store/uiStore';
import { alertColor } from '../../lib/alertParsing';
import { LSR_COLORS, LSR_HOURS_BACK } from '../../lib/lsrParsing';
import { SPC_BADGE_COLORS } from '../../lib/spcOutlook';
import { INSPECT_RADIUS_MI, inspectWeather } from '../../lib/pointInspection';
import { TerminalPanel } from '../shared/TerminalPanel';

export function InspectHomeButton() {
  const home = useSettingsStore((s) => s.homeLocation);
  return (
    <button
      className="retro-btn text-xs px-2 py-0.5 disabled:opacity-40"
      disabled={!home}
      title={home ? 'Inspect weather at your saved home' : 'Set a home location in Settings'}
      onClick={() => {
        if (!home) return;
        usePointInspectorStore.getState().inspect(home);
        useUIStore.getState().focusMap({ kind: 'point', key: 'inspect-home', ...home, zoom: 8 });
      }}
    >
      At home
    </button>
  );
}

function utc(date: Date) {
  return date.toISOString().slice(0, 16).replace('T', ' ') + 'Z';
}

function FeedSection({ title, updated, failed, children }: {
  title: string; updated: Date | null; failed: boolean; children: ReactNode;
}) {
  let status = failed ? 'Feed unavailable' : 'Loading…';
  if (updated) status = (failed ? 'Stale · last updated ' : 'Updated ') + utc(updated);
  return (
    <section className="px-3 py-2.5 border-t border-terminal-border text-xs space-y-1">
      <h3 className="text-amber font-bold">{title}</h3>
      <p className={failed ? 'text-amber' : 'text-phosphor-dim'}>{status}</p>
      {updated && children}
    </section>
  );
}

export function PointInspectorPanel() {
  const point = usePointInspectorStore((s) => s.point);
  const close = usePointInspectorStore((s) => s.close);
  const alerts = useAlertStore((s) => s.alerts);
  const lastAlerts = useAlertStore((s) => s.lastFetched);
  const alertsFailed = useAlertStore((s) => s.unavailable);
  const outlook = useSpcStore((s) => s.outlookFeatures);
  const lastOutlook = useSpcStore((s) => s.outlookFetchedAt);
  const outlookFailed = useSpcStore((s) => s.outlookFailed);
  const reports = useSpcStore((s) => s.lsrs);
  const lastReports = useSpcStore((s) => s.lsrFetchedAt);
  const reportsFailed = useSpcStore((s) => s.lsrFailed);
  const clock = useLsrFilters((s) => s.now);
  const now = Math.max(clock, lastAlerts?.getTime() ?? 0, lastReports?.getTime() ?? 0);
  const result = useMemo(() => point && inspectWeather(point, alerts, outlook, reports, now),
    [point, alerts, outlook, reports, now]);
  const risk = result?.outlookFeature;
  return (
    <TerminalPanel title="WHAT’S NEAR HERE?" onClose={close}>
      {point && result ? (
        <>
          <p className="px-3 py-2 tabular-nums text-phosphor text-sm">
            {Math.abs(point.lat).toFixed(3)}° {point.lat < 0 ? 'S' : 'N'} · {Math.abs(point.lon).toFixed(3)}° {point.lon < 0 ? 'W' : 'E'}
          </p>
          <FeedSection title="NWS watches and warnings" updated={lastAlerts} failed={alertsFailed}>
            {result.coveringAlerts.length ? (
              <ul className="space-y-2">
                {result.coveringAlerts.map((alert) => (
                  <li key={alert.id}>
                    <strong style={{ color: alertColor(alert.event) }}>{alert.event}</strong>
                    <p>{alert.areaDescription || alert.headline}</p>
                    <p className="text-phosphor-dim">Expires {utc(alert.expires)}</p>
                  </li>
                ))}
              </ul>
            ) : <p>No mapped watches or warnings at this point.</p>}
            {result.missingBoundaries > 0 && (
              <p className="text-amber">
                Coverage incomplete. {result.missingBoundaries} active {result.missingBoundaries === 1 ? 'alert has' : 'alerts have'} unmapped boundaries nationwide.
              </p>
            )}
          </FeedSection>
          <FeedSection title="SPC Day 1 outlook" updated={lastOutlook} failed={outlookFailed}>
            {risk
              ? <p className="font-bold" style={{ color: SPC_BADGE_COLORS[risk.label] }}>{risk.label2 || risk.label}</p>
              : <p>Outside the mapped outlook areas.</p>}
          </FeedSection>
          <FeedSection title={`Storm reports within ${INSPECT_RADIUS_MI} mi`} updated={lastReports} failed={reportsFailed}>
            <p className="text-phosphor-dim">Past {LSR_HOURS_BACK} hours · nearest first</p>
            {result.nearby.length ? (
              <ol className="space-y-2">
                {result.nearby.map(({ report, miles }) => (
                  <li key={report.id}>
                    <div className="flex justify-between gap-2">
                      <strong style={{ color: LSR_COLORS[report.type] }}>{report.type} {report.magnitude}</strong>
                      <span className="shrink-0">{miles.toFixed(1)} mi</span>
                    </div>
                    {report.location && <p>{report.location}</p>}
                    <time className="text-phosphor-dim" dateTime={report.time.toISOString()}>{utc(report.time)}</time>
                  </li>
                ))}
              </ol>
            ) : <p>No reports in this area and time window.</p>}
          </FeedSection>
        </>
      ) : (
        <p className="px-3 py-3 text-xs text-phosphor-dim">
          Click the map or choose At home. With the map focused, pan with the arrow keys and press Enter to inspect its center.
        </p>
      )}
    </TerminalPanel>
  );
}
