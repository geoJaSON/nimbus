import { LSR_COLORS } from '../../lib/lsrParsing';
import { LSR_BIN_MS, REPORT_TYPES, type ReportBin } from '../../lib/lsrQuery';

function utc(ms: number) {
  return new Date(ms).toISOString().slice(11, 16) + 'Z';
}

function binLabel(bin: ReportBin) {
  const counts = REPORT_TYPES.filter((type) => bin.byType[type]).map((type) => `${bin.byType[type]} ${type.toLowerCase()}`);
  return `${utc(bin.start)}–${utc(bin.start + LSR_BIN_MS)} · ${bin.count} report${bin.count === 1 ? '' : 's'}` +
    (counts.length ? ` (${counts.join(', ')})` : '');
}

interface Props {
  bins: ReportBin[];
  selectedBin: ReportBin | undefined;
  now: number;
  since: number;
  selectBin: (start: number | null) => void;
}

export function ReportTimeline({ bins, selectedBin, now, since, selectBin }: Props) {
  const peak = Math.max(1, ...bins.map((bin) => bin.count));
  const types = REPORT_TYPES.filter((type) => bins.some((bin) => bin.byType[type]));

  return (
    <figure className="px-3 py-2 border-b border-terminal-border">
      <figcaption className="flex justify-between gap-2 mb-1 text-xs text-phosphor-dim">
        <span>REPORTS / 30 MIN</span>
        {types.length > 0 && <span>PEAK {peak}</span>}
      </figcaption>
      <div className="flex gap-px h-14 border-b border-terminal-border" aria-label="Report counts by half hour">
        {bins.map((bin) => (
          <button
            key={bin.start}
            type="button"
            title={binLabel(bin)}
            aria-label={binLabel(bin)}
            aria-pressed={selectedBin === bin}
            disabled={bin.count === 0 && selectedBin !== bin}
            onClick={() => selectBin(selectedBin === bin ? null : bin.start)}
            className={`flex flex-col-reverse flex-1 min-w-0 h-full focus-visible:outline focus-visible:outline-1 focus-visible:outline-phosphor ${selectedBin === bin ? 'outline outline-1 outline-phosphor bg-phosphor-dark' : 'enabled:hover:bg-phosphor-dark'}`}
          >
            {REPORT_TYPES.map((type) => bin.byType[type] ? (
              <span key={type} className="block w-full" style={{
                height: `${(bin.byType[type]! / peak) * 100}%`, backgroundColor: LSR_COLORS[type],
              }} />
            ) : null)}
          </button>
        ))}
      </div>
      <div className="flex justify-between text-xs text-phosphor-dim tabular-nums mt-0.5">
        <span>{utc(since)}</span><span>{utc(now)}</span>
      </div>
      {types.length > 0 && (
        <div aria-label="Report types" className="flex flex-wrap gap-x-2 mt-1 text-[0.7rem] text-phosphor-dim">
          {types.map((type) => (
            <span key={type}><span aria-hidden="true" style={{ color: LSR_COLORS[type] }}>■</span> {type}</span>
          ))}
        </div>
      )}
      {selectedBin && (
        <button type="button" onClick={() => selectBin(null)} className="text-xs text-phosphor mt-1 underline"
          aria-label="Clear selected time bin">
          {utc(selectedBin.start)}–{utc(selectedBin.start + LSR_BIN_MS)} · Clear
        </button>
      )}
    </figure>
  );
}
