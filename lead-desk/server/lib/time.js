const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

// Midnight IST at the start of the day containing `now`, whatever the server's timezone.
export function startOfIstDay(now) {
  const ymd = new Date(now.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
  return new Date(`${ymd}T00:00:00+05:30`);
}
