export function FeedFailureNotice({ lastSuccess }: { lastSuccess: Date | null }) {
  return (
    <div role="status" className="px-3 py-2 text-xs text-amber border-b border-terminal-border">
      {lastSuccess
        ? `STALE · LAST UPDATED ${lastSuccess.toISOString().slice(0, 16).replace('T', ' ')}Z`
        : 'FEED UNAVAILABLE'}
    </div>
  );
}
