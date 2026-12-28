/** Round a duration in seconds to the nearest 15-minute boundary (900 seconds). */
export function roundToNearest15Min(seconds: number): number {
  const quarterHour = 900; // 15 * 60
  return Math.round(seconds / quarterHour) * quarterHour;
}

/** Format a date as YYYY-MM-DD in local time (`toISOString` would give the UTC day). */
export function toLocalDateString(date: Date): string {
  const yyyy = date.getFullYear();
  const mm = `${date.getMonth() + 1}`.padStart(2, '0');
  const dd = `${date.getDate()}`.padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function msToHMS(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const hh = String(Math.floor(s / 3600)).padStart(2, '0');
  const mm = String(Math.floor((s % 3600) / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return `${hh}:${mm}:${ss}`;
}

export function elapsedNow(state: PunchInState): number {
  return (state.running && state.startTs) ? (Date.now() - state.startTs) : 0;
}

export function fmtWallClock(ts: number): string {
  const d = new Date(ts);
  const yyyy = d.getFullYear();
  const mm = `${d.getMonth() + 1}`.padStart(2, '0');
  const dd = `${d.getDate()}`.padStart(2, '0');
  const hh = `${d.getHours()}`.padStart(2, '0');
  const mi = `${d.getMinutes()}`.padStart(2, '0');
  const ss = `${d.getSeconds()}`.padStart(2, '0');
  return `${yyyy}-${mm}-${dd} ${hh}:${mi}:${ss}`;
}