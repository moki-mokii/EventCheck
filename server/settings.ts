export const templateVersion = 'EventCheck Template 1.1'
export const workbenchApiVersion = 1

export const fields = {
  event_id: 'Stable ID shared by every revision of this event.',
  version: 'Settings revision, such as v1 or v2.',
  timezone: 'IANA time zone for the event, such as Asia/Hong_Kong.',
  earn_start: 'First earning day at local midnight, with a UTC offset.',
  earn_end_exclusive: 'Local midnight after the last earning day, with a UTC offset.',
  redeem_start: 'Optional redemption opening with a UTC offset. Defaults to earn_start.',
  redeem_end_exclusive: 'Exclusive redemption deadline with a UTC offset.',
  eligible_min_level: 'Minimum player level.',
  token_id: 'Stable token ID.',
  initial_tokens: 'Guaranteed starting free balance.',
  daily_free_tokens: 'Guaranteed free tokens per completed daily task.',
  free_sources_complete: 'True when the settings list every applicable free source.',
  reward_id: 'Stable reward ID.',
  reward_name: 'Player-facing reward name.',
  reward_cost: 'Token cost for one redemption.',
  max_redemptions: 'Maximum redemptions per eligible player.',
} as const

export type Field = keyof typeof fields
type NumberField = 'eligible_min_level' | 'initial_tokens' | 'daily_free_tokens' | 'reward_cost' | 'max_redemptions'
export type Settings = Partial<Record<Exclude<Field, NumberField | 'free_sources_complete'>, string>>
  & Partial<Record<NumberField, number>> & { event_id: string, version: string, free_sources_complete?: boolean }

export class ReviewError extends Error {
  readonly status: number
  constructor(message: string, status = 400) { super(message); this.status = status }
}

const numericFields = new Set<string>(['eligible_min_level', 'initial_tokens', 'daily_free_tokens', 'reward_cost', 'max_redemptions'])
const dates = ['earn_start', 'earn_end_exclusive', 'redeem_start', 'redeem_end_exclusive'] as const
const stamp = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2}):(\d{2})(Z|[+-]\d{2}:\d{2})$/
export const day = 86_400_000

export function calendarDays(start: string, end: string) {
  return (Date.parse(end.slice(0, 10)) - Date.parse(start.slice(0, 10))) / day
}

export function validZone(zone: string) {
  try { new Intl.DateTimeFormat('en', { timeZone: zone }); return !/^[+-]/.test(zone) }
  catch { return false }
}

export function localTime(ms: number, timeZone: string) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  }).formatToParts(ms)
  const part = (kind: Intl.DateTimeFormatPartTypes) => parts.find(p => p.type === kind)?.value
  return `${part('year')}-${part('month')}-${part('day')}T${part('hour')}:${part('minute')}:${part('second')}`
}

export function localInstant(local: string, zone: string) {
  const wall = Date.parse(local + 'Z')
  if (!Number.isFinite(wall) || new Date(wall).toISOString().slice(0, 19) !== local) return undefined
  const offsets = new Set([-day, 0, day].map(delta => Date.parse(localTime(wall + delta, zone) + 'Z') - wall - delta))
  const matches = [...offsets].map(offset => wall - offset).filter(ms => localTime(ms, zone) === local)
  return matches.length === 1 ? matches[0] : undefined
}

function verifyUniqueFields(raw: string) {
  const names = new Set<string>()
  let depth = 0
  for (const token of raw.matchAll(/"(?:\\.|[^"\\])*"|[{}\[\]]/g)) {
    const value = token[0]
    if (value === '{' || value === '[') depth++
    else if (value === '}' || value === ']') depth--
    else if (depth === 1 && /^\s*:/.test(raw.slice(token.index + value.length))) {
      const name: string = JSON.parse(value)
      if (names.has(name)) throw new ReviewError('/' + name + ': remove the duplicate field and keep one value.')
      names.add(name)
    }
  }
}

export function readSettings(raw: unknown): Settings {
  if (typeof raw !== 'string' || raw.length > 25_000) throw new ReviewError('Paste a JSON settings object under 25,000 characters.')
  let input: Record<string, unknown>
  try { input = JSON.parse(raw.replace(/^\uFEFF/, '')) }
  catch { throw new ReviewError('Invalid JSON. Use double quotes for fields and remove trailing commas.') }
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new ReviewError('Settings must be a JSON object.')
  verifyUniqueFields(raw)
  for (const [key, value] of Object.entries(input)) {
    if (!Object.hasOwn(fields, key)) throw new ReviewError(`/${key}: field is outside the EventCheck template.`)
    if (numericFields.has(key)) {
      if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0)
        throw new ReviewError(`/${key}: use a non-negative JSON integer, for example 6.`)
    } else if (key === 'free_sources_complete') {
      if (typeof value !== 'boolean') throw new ReviewError('/free_sources_complete: use the JSON boolean true or false.')
    } else if (typeof value !== 'string' || !value.trim() || value !== value.trim() || value.length > 120 || /[\r\n]/.test(value)) {
      throw new ReviewError(`/${key}: use a non-empty string without surrounding whitespace.`)
    }
  }
  if (!input.event_id || !input.version) throw new ReviewError('/event_id and /version are required. For example, use "starfarer" and "v1".')
  const settings = input as Settings
  if (settings.timezone && !validZone(settings.timezone)) throw new ReviewError('/timezone: use an IANA time zone such as Asia/Hong_Kong.')
  for (const field of dates) {
    const value = settings[field]
    if (!value) continue
    const match = value.match(stamp)
    const wall = value.slice(0, 19)
    const local = Date.parse(wall + 'Z')
    const instant = Date.parse(value)
    if (!match || !Number.isFinite(instant) || !Number.isFinite(local) || new Date(local).toISOString().slice(0, 19) !== wall)
      throw new ReviewError(`/${field}: use a valid timestamp such as 2026-12-01T00:00:00+08:00.`)
    if (settings.timezone && localTime(instant, settings.timezone) !== wall)
      throw new ReviewError(`/${field}: the offset must match /timezone on that date.`)
    if ((field === 'earn_start' || field === 'earn_end_exclusive') && wall.slice(11) !== '00:00:00')
      throw new ReviewError(`/${field}: earning boundaries must be at local midnight.`)
  }
  if (settings.earn_start && settings.earn_end_exclusive &&
      (calendarDays(settings.earn_start, settings.earn_end_exclusive) < 1 ||
        Date.parse(settings.earn_start) >= Date.parse(settings.earn_end_exclusive)))
    throw new ReviewError('/earn_end_exclusive: use a local midnight after /earn_start.')
  const opening = settings.redeem_start ?? settings.earn_start
  if (opening && settings.redeem_end_exclusive && Date.parse(opening) >= Date.parse(settings.redeem_end_exclusive))
    throw new ReviewError('/redeem_end_exclusive: set it after /redeem_start, or after /earn_start when the opening defaults to it.')
  return settings
}

export function matchEvent(announcement: string, settings: Settings) {
  for (const match of announcement.matchAll(/\bevent[ _-]+id\s*[:=]\s*["']?([\w-]+(?:\.[\w-]+)*)/gi)) {
    if (match[1] !== settings.event_id)
      throw new ReviewError(`Announcement event ID "${match[1]}" differs from settings event ID "${settings.event_id}".`)
  }
}
