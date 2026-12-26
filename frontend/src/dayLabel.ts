const localDay = (d: Date) => d.toLocaleDateString('sv-SE'); // sv-SE formats as yyyy-MM-dd
// Spelled out because ICU's short months vary ("Sep" vs "Sept") between runtimes.
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function dayLabel(sentAt: string) {
  const date = new Date(sentAt);
  const day = localDay(date);
  const now = new Date();
  if (day === localDay(now)) return 'Today';
  const thisYear = date.getFullYear() === now.getFullYear();
  now.setDate(now.getDate() - 1);
  if (day === localDay(now)) return 'Yesterday';
  const weekday = date.toLocaleDateString('en-GB', { weekday: 'short' });
  return `${weekday} ${date.getDate()} ${MONTHS[date.getMonth()]}${thisYear ? '' : ` ${date.getFullYear()}`}`;
}
