import { useSpcStore } from '../../store/spcStore';
import { useUIStore } from '../../store/uiStore';
import { useRadarStore } from '../../store/radarStore';
import { useSettingsStore } from '../../store/settingsStore';
import { useLsrFilters, useLsrQuery } from '../../hooks/useLsrQuery';
import { LSR_COLORS, LSR_HOURS_BACK, LSR_RANGE_KM } from '../../lib/lsrParsing';
import { REPORT_RADII_MI, REPORT_TYPES, type LsrFilters } from '../../lib/lsrQuery';
import { TerminalPanel } from '../shared/TerminalPanel';
import { FeedFailureNotice } from '../shared/FeedFailureNotice';
import { ReportTimeline } from './ReportTimeline';
import type { LocalStormReport } from '../../types';

interface LSRPanelProps {
  onClose: () => void;
}

export function LSRPanel({ onClose }: LSRPanelProps) {
  const { bins, visibleReports, selectedBin, now, since } = useLsrQuery();
  const fetchedAt = useSpcStore((s) => s.lsrFetchedAt);
  const failed = useSpcStore((s) => s.lsrFailed);
  const selectedLsrId = useSpcStore((s) => s.selectedLsrId);
  const selectLsr = useSpcStore((s) => s.selectLsr);
  const focusMap = useUIStore((s) => s.focusMap);
  const selectBin = useLsrFilters((s) => s.selectBin);
  const station = useRadarStore((s) => s.station);
  const selected = visibleReports.find((report) => report.id === selectedLsrId);
  const anchor = useLsrFilters((s) => s.filters.anchor);

  function showReport(report: LocalStormReport) {
    selectLsr(report.id);
    focusMap({ key: `lsr-${report.id}-${Date.now()}`, kind: 'point', lon: report.lon, lat: report.lat });
  }

  return (
    <TerminalPanel title={`LSR (${visibleReports.length})`} onClose={onClose} width="w-80">
      {failed && <FeedFailureNotice lastSuccess={fetchedAt} />}
      {selected ? (
        <LsrDetail lsr={selected} onBack={() => selectLsr(null)} />
      ) : (
        <>
          <ReportFilters />
          {fetchedAt && (
            <ReportTimeline bins={bins} selectedBin={selectedBin} selectBin={selectBin} now={now} since={since} />
          )}
          {visibleReports.map((report) => <LsrRow key={report.id} lsr={report} onSelect={showReport} />)}
          {visibleReports.length === 0 && !failed && (
            <div className="p-4 text-center text-xs text-phosphor-dim">
              {!fetchedAt ? 'FETCHING…' : !station && anchor === 'station' ? 'SELECT A STATION' : 'NO MATCHING REPORTS'}
            </div>
          )}
          {fetchedAt && !failed && (
            <div className="px-3 py-2 text-xs text-phosphor-dim">
              UPDATED {fetchedAt.toISOString().slice(11, 19)}Z
            </div>
          )}
        </>
      )}
    </TerminalPanel>
  );
}

function ReportFilters() {
  const filters = useLsrFilters((s) => s.filters);
  const changeFilters = useLsrFilters((s) => s.changeFilters);
  const hasHome = useSettingsStore((s) => s.homeLocation !== null);
  const selectClass = 'mt-1 block w-full min-w-0 bg-terminal text-phosphor border border-terminal-border px-1 py-0.5';
  return (
    <div className="grid grid-cols-2 gap-x-2 gap-y-1.5 px-3 py-2 border-b border-terminal-border text-xs text-phosphor-dim">
      <div>
        <label htmlFor="lsr-type">Type</label>
        <select id="lsr-type" value={filters.type} className={selectClass}
          onChange={(e) => changeFilters({ type: e.target.value as LsrFilters['type'] })}>
          <option value="ALL">All reports</option>
          {REPORT_TYPES.map((type) => <option key={type} value={type}>{type}</option>)}
        </select>
      </div>
      <div>
        <label htmlFor="lsr-time">Time</label>
        <select id="lsr-time" value={filters.hours} className={selectClass}
          onChange={(e) => changeFilters({ hours: Number(e.target.value) })}>
          {[1, 3, 6, LSR_HOURS_BACK].map((hours) => (
            <option key={hours} value={hours}>Last {hours} {hours === 1 ? 'hour' : 'hours'}</option>
          ))}
        </select>
      </div>
      <div className="col-span-2">
        <label htmlFor="lsr-area">Area</label>
        <select id="lsr-area" value={filters.radiusMiles === null ? 'radar' : `${filters.anchor}-${filters.radiusMiles}`}
          className={selectClass} onChange={(e) => {
            const [anchor, distance] = e.target.value.split('-');
            changeFilters({ anchor: anchor === 'home' ? 'home' : 'station', radiusMiles: distance ? Number(distance) : null });
          }}>
          <option value="radar">Radar range ({LSR_RANGE_KM} km)</option>
          <optgroup label="Selected station">
            {REPORT_RADII_MI.map((miles) => <option key={miles} value={`station-${miles}`}>{miles} mi from station</option>)}
          </optgroup>
          <optgroup label={hasHome ? 'Saved home' : 'Home · set in Settings'} disabled={!hasHome}>
            {REPORT_RADII_MI.map((miles) => <option key={miles} value={`home-${miles}`}>{miles} mi from home</option>)}
          </optgroup>
        </select>
      </div>
    </div>
  );
}

function LsrRow({ lsr, onSelect }: { lsr: LocalStormReport; onSelect: (l: LocalStormReport) => void }) {
  const color = LSR_COLORS[lsr.type];
  const ageMin = Math.round((Date.now() - lsr.time.getTime()) / 60000);

  return (
    <button
      onClick={() => onSelect(lsr)}
      className="w-full text-left px-3 py-2 border-b border-terminal-border-dim hover:bg-phosphor-dark transition-colors"
    >
      <div className="flex items-start justify-between gap-2">
        <span className="text-xs font-bold shrink-0" style={{ color }}>
          ◆ {lsr.type}
        </span>
        <span className="text-xs tabular-nums shrink-0 text-phosphor-dim">
          {ageMin < 60 ? `${ageMin}M AGO` : `${Math.round(ageMin / 60)}H AGO`}
        </span>
      </div>
      <div className="text-xs text-phosphor-dim mt-0.5 truncate">
        {lsr.magnitude ? `${lsr.magnitude} · ` : ''}{lsr.location}
      </div>
    </button>
  );
}

function LsrDetail({ lsr, onBack }: { lsr: LocalStormReport; onBack: () => void }) {
  const color = LSR_COLORS[lsr.type];

  return (
    <div className="flex flex-col h-full">
      <div className="px-3 py-2 border-b border-terminal-border shrink-0">
        <button onClick={onBack} className="text-xs text-phosphor-dim hover:text-phosphor mb-1">
          ← BACK TO LIST
        </button>
        <div className="text-xs font-bold" style={{ color }}>
          {lsr.type}
        </div>
        <div className="text-xs text-phosphor-dim">{lsr.remarks}</div>
      </div>

      <div className="px-3 py-2 border-b border-terminal-border text-xs text-phosphor-dim shrink-0 space-y-0.5">
        <div>
          TIME: <span className="text-phosphor">{lsr.time.toISOString().slice(0, 16).replace('T', ' ')}Z</span>
        </div>
        <div>
          LOCATION: <span className="text-phosphor">{lsr.location}</span>
        </div>
        {lsr.magnitude && (
          <div>
            MAGNITUDE: <span className="text-phosphor">{lsr.magnitude}</span>
          </div>
        )}
        <div>
          LAT/LON: <span className="text-phosphor tabular-nums">{lsr.lat.toFixed(2)}N {Math.abs(lsr.lon).toFixed(2)}W</span>
        </div>
        <div>
          SOURCE: <span className="text-phosphor">{lsr.source}</span>
        </div>
      </div>
    </div>
  );
}
