const time: Intl.DateTimeFormatOptions = { hour: 'numeric', minute: '2-digit' }

/** When the customer ordered, as every screen shows it: "Today, 8:10 AM" or "Dec 20, 4:12 PM". */
export function formatOrderTime(orderedAt: string, now = new Date()): string {
  const ordered = new Date(orderedAt)
  if (ordered.toDateString() === now.toDateString()) {
    return `Today, ${ordered.toLocaleTimeString('en-US', time)}`
  }

  const year = ordered.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' as const }
  return ordered.toLocaleString('en-US', { month: 'short', day: 'numeric', ...year, ...time })
}
