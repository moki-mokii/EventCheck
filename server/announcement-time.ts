export type AnnouncementDate = {
  year?: string, month: string, date: string, hour: string, minute: string, second: string, zone?: string,
  ambiguousMidnight?: boolean,
}

const months = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december']
const monthName = '(?<monthName>[A-Za-z]{3,9})'
const yearSuffix = '(?:,? (?<year>\\d{4}))?'
const isoClock = '(?<hour>\\d{1,2}):(?<minute>\\d{2})(?::(?<second>\\d{2}))?'
const englishClock = '(?:(?<hour>\\d{1,2})(?::(?<minute>\\d{2})(?::(?<second>\\d{2}))?)?(?: ?(?<meridiem>[ap]\\.?m\\.?))?|(?<namedClock>noon|midnight))'
const zone = '(?: ?(?<zone>Z|UTC[+-]\\d{1,2}(?::\\d{2})?|UTC|GMT|HKT|Hong Kong time|[A-Za-z_+-]+(?:/[A-Za-z0-9_+-]+)+|[+-]\\d{2}:\\d{2}))?'
const calendars = [monthName + ' (?<date>\\d{1,2})' + yearSuffix, '(?<date>\\d{1,2}) ' + monthName + yearSuffix]
const dateFormats = [
  '(?<year>\\d{4})-(?<month>\\d{2})-(?<date>\\d{2})[T ]' + isoClock + zone,
  ...calendars.flatMap(calendar => [calendar + ',? (?:at )?' + englishClock + zone, englishClock + zone + ' on ' + calendar]),
].map(pattern => new RegExp('^' + pattern + '$', 'i'))

export function dateFrom(text: string): AnnouncementDate | undefined {
  for (const format of dateFormats) {
    const parts = text.match(format)?.groups
    if (!parts) continue
    const name = parts.monthName?.toLowerCase()
    const monthIndex = name === 'sept' ? 8 : months.findIndex(month => name === month || name === month.slice(0, 3))
    if (!parts.month && monthIndex < 0) return
    const named = parts.namedClock?.toLowerCase()
    if (!named && !parts.meridiem && !parts.minute) return
    let hour = named ? (named === 'noon' ? 12 : 0) : Number(parts.hour)
    if (parts.meridiem) {
      if (hour < 1 || hour > 12) return
      hour = hour % 12 + (parts.meridiem[0].toLowerCase() === 'p' ? 12 : 0)
    }
    return {
      year: parts.year, month: parts.month ?? String(monthIndex + 1).padStart(2, '0'),
      date: parts.date.padStart(2, '0'), hour: String(hour).padStart(2, '0'), minute: parts.minute ?? '00',
      second: parts.second ?? '00', zone: parts.zone, ...(named === 'midnight' ? { ambiguousMidnight: true } : {}),
    }
  }
}

export function announcementSentences(line: string) {
  const text = withoutBullet(line.trim())
  const sentences: string[] = []
  let start = 0
  for (const boundary of text.matchAll(/(?<=[.!?])\s+/g)) {
    const end = boundary.index
    const next = end + boundary[0].length
    const abbreviation = /\b[ap]\.m\.$/i.test(text.slice(Math.max(0, end - 5), end))
    if (abbreviation && /^(?:UTC\b|GMT\b|HKT\b|Hong Kong time\b|[A-Za-z_-]+\/|[+-]\d|on\b|to\b)/i.test(text.slice(next))) continue
    sentences.push(text.slice(start, end))
    start = next
  }
  if (start < text.length) sentences.push(text.slice(start))
  return sentences
}

export function withoutBullet(text: string) {
  return text.replace(/^(?:[-*+•]|\d{1,3}[.)])\s+/, '')
}
