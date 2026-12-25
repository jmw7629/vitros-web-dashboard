/** Date and time in the viewer's own timezone, with the year so old records are unambiguous. */
export function remStamp(value: string): string | null {
  const at = new Date(value);
  return Number.isNaN(at.getTime())
    ? null
    : at.toLocaleString(undefined, { year: "numeric", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

/** Most recent update across a set of units, or null when none has been updated. */
export function latestUpdate(rows: { progressUpdatedAt?: string | null }[]): string | null {
  let latest: string | null = null;
  for (const { progressUpdatedAt: at } of rows) {
    if (at && !Number.isNaN(Date.parse(at)) && (!latest || Date.parse(at) > Date.parse(latest))) latest = at;
  }
  return latest;
}

/**
 * When a unit's record last changed. Workbook imports also move this time, so the
 * engineer is labelled separately instead of being credited with the change.
 */
export function RemTimestamp({ updatedAt, engineer }: { updatedAt?: string | null; engineer?: string | null }) {
  const text = updatedAt ? remStamp(updatedAt) : null;
  return (
    <div className="text-xs text-slate-400 mt-2">
      {text && updatedAt ? <>Updated <time dateTime={updatedAt}>{text}</time></> : "No updates recorded yet"}
      {engineer && <span className="block">Last engineer: {engineer}</span>}
    </div>
  );
}
