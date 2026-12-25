import { QUIET_DAYS, relativeAge } from "../../lib/remBoard";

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

/** "6 d ago", in the warning color once an active unit has gone quiet. */
export function RemAge({ updatedAt, quiet = false }: { updatedAt?: string | null; quiet?: boolean }) {
  const age = relativeAge(updatedAt);
  return age ? <span className={quiet ? "rw-warn font-semibold" : "rw-sub"} title={quiet ? `No update for ${QUIET_DAYS} days or more` : undefined}>{age}</span> : null;
}

/**
 * When a unit's record last changed. Workbook imports also move this time, so the
 * engineer is labelled separately instead of being credited with the change.
 */
export function RemTimestamp({ updatedAt, engineer, quiet }: { updatedAt?: string | null; engineer?: string | null; quiet?: boolean }) {
  const text = updatedAt ? remStamp(updatedAt) : null;
  return (
    <span className="rw-sub block text-xs leading-5">
      {text && updatedAt
        ? <span className="flex flex-wrap justify-between gap-x-2"><span>Updated <time dateTime={updatedAt}>{text}</time></span><RemAge updatedAt={updatedAt} quiet={quiet} /></span>
        : "No updates recorded yet"}
      {engineer && <span className="block">Last engineer: {engineer}</span>}
    </span>
  );
}
