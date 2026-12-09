// Sensitive drafts/results are per-tab, expire after 30 minutes, and never use localStorage.
const TTL = 30 * 60 * 1000;
export function readSession(key, fallback = null) {
  try {
    const value = JSON.parse(sessionStorage.getItem(key));
    if (value && Date.now() < value.expires) return value.data;
    sessionStorage.removeItem(key);
  } catch {
    sessionStorage.removeItem(key);
  }
  return fallback;
}
export function writeSession(key, data) {
  try {
    sessionStorage.setItem(
      key,
      JSON.stringify({ expires: Date.now() + TTL, data }),
    );
  } catch {
    /* Full/disabled storage does not block file operations. */
  }
}
export function localDate(value, time = false) {
  if (!value) return "아직 없음";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("ko-KR", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    ...(time ? { hour: "2-digit", minute: "2-digit" } : {}),
  }).format(date);
}

// Backend offsets count Unicode code points, not JavaScript UTF-16 units.
// Iterate only as far as needed; do not duplicate a multi-megabyte document.
export function sourceSlice(text, start, end) {
  let index = 0;
  let result = "";
  for (const character of text) {
    if (index >= end) break;
    if (index >= start) result += character;
    index++;
  }
  return result;
}
