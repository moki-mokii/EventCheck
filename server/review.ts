import { randomUUID } from 'node:crypto'
import type { Claim, Extraction, Kind, SourceQuote } from './claims.ts'
import { calendarDays, fields, localInstant, localTime, matchEvent, readSettings, ReviewError, templateVersion, validZone } from './settings.ts'
import type { Settings, Field } from './settings.ts'

export type Status = 'Consistent' | 'Conflict' | 'Needs Confirmation'
export type Clarification = 'announcementZone' | 'freeSources'
export type Answer = { value: string | boolean, recordedAt: string }
export type Answers = Partial<Record<Clarification, Answer>>
export type Finding = {
  claim: Claim, status: Status, title: string, detail: string, fields: Field[],
  math?: string, available?: number, required?: number, previewPrice?: number,
  clarification?: Clarification, related?: string, condition?: SourceQuote, change?: 'Resolved' | 'Still Open' | 'New Conflict',
  previousClaimId?: string,
}
export type Mode = 'your' | 'sample' | 'local' | 'demo'
export type ReviewActivity = {
  action: 'live' | 'local' | 'revision' | 'materials' | 'clarification', model?: string, modelRequests: number, elapsedMs: number,
}
export type Report = {
  id: string, previousId?: string, number: number, checkedAt: string, mode: Mode,
  announcement: string, settings: Settings, findings: Finding[], gaps: string[],
  answers: Answers, changedFields: Field[], warnings: string[], rechecked: number, template: string,
  conditions?: SourceQuote[],
  activity?: ReviewActivity,
  announcementChanged?: boolean,
  unmatchedConflicts?: string[],
  earlierConflicts?: EarlierConflict[],
}
export type EvidenceSource = Pick<Report, 'id' | 'number' | 'checkedAt' | 'mode' | 'settings' | 'answers' | 'template'>
export type EarlierConflict = { source: EvidenceSource, finding: Finding }
export type Preview = { baseId: string, currentPrice: number, price: number, effects: { before: Finding, after: Finding }[] }

const dependencies: Record<Kind, Field[]> = {
  earn_start: ['timezone', 'earn_start'],
  earn_end_exclusive: ['timezone', 'earn_end_exclusive'],
  earn_days: ['timezone', 'earn_start', 'earn_end_exclusive'],
  redeem_start: ['timezone', 'redeem_start', 'earn_start'],
  redeem_end_exclusive: ['timezone', 'redeem_end_exclusive'],
  eligibility: ['eligible_min_level'],
  initial_tokens: ['initial_tokens', 'token_id'],
  daily_free_tokens: ['daily_free_tokens', 'token_id'],
  reward_cost: ['reward_id', 'reward_name', 'reward_cost', 'token_id'],
  max_redemptions: ['reward_id', 'reward_name', 'max_redemptions'],
  reachability: ['timezone', 'earn_start', 'earn_end_exclusive', 'redeem_start', 'redeem_end_exclusive', 'eligible_min_level',
    'token_id', 'initial_tokens', 'daily_free_tokens', 'free_sources_complete', 'reward_id', 'reward_name', 'reward_cost', 'max_redemptions'],
}

const labels: Record<Kind, string> = {
  earn_start: 'Earning start', earn_end_exclusive: 'Earning deadline', earn_days: 'Earning duration',
  redeem_start: 'Redemption opening', redeem_end_exclusive: 'Redemption deadline',
  eligibility: 'Player eligibility', initial_tokens: 'Starting balance', daily_free_tokens: 'Daily token earnings',
  reward_cost: 'Announced redemption price', max_redemptions: 'Redemption limit', reachability: 'Reward reachability',
}

function normalizeName(name: string) {
  return name.normalize('NFKC').toLowerCase().replace(/[’‘]/g, "'").replace(/[-_\s]+/g, ' ').trim()
}

function matchesToken(announced: string, configured: string) {
  const name = normalizeName(announced)
  const id = normalizeName(configured)
  return /^tokens?$/.test(name) || name === id || name === id + 's' || name + 's' === id
}

function uniqueByKey<T>(items: Iterable<T>, key: (item: T) => string) {
  const index = new Map<string, T | null>()
  for (const item of items) {
    const label = key(item)
    index.set(label, index.has(label) ? null : item)
  }
  return index
}

function claimEvidenceKey(claim: Claim) {
  return JSON.stringify([claim.kind, claim.quote])
}

function matchPreviousFindings(previous: Report, current: Claim[], settings: Settings) {
  const matched = new Map<string, Finding>()
  const remainingOld = new Map(previous.findings.map(finding => [finding.claim.id, finding]))
  const remainingNew = new Map(current.map(claim => [claim.id, claim]))
  const matchUnique = (key: (claim: Claim, settings: Settings) => string) => {
    const oldGroups = uniqueByKey(remainingOld.values(), finding => key(finding.claim, previous.settings))
    const newGroups = uniqueByKey(remainingNew.values(), claim => key(claim, settings))
    for (const [group, claim] of newGroups) {
      const before = oldGroups.get(group)
      if (!claim || !before) continue
      matched.set(claim.id, before)
      remainingOld.delete(before.claim.id)
      remainingNew.delete(claim.id)
    }
  }
  matchUnique(claimEvidenceKey)
  matchUnique((claim, inputs) => JSON.stringify([
    claim.kind, claim.reward ? normalizeName(claim.reward) : undefined,
    claim.currency ? normalizeName(inputs.token_id && matchesToken(claim.currency, inputs.token_id) ? inputs.token_id : claim.currency) : undefined,
  ]))
  const verifiedQuotes = new Set(current.map(claimEvidenceKey))
  return { matched, unmatchedConflicts: [...remainingOld.values()]
    .filter(f => f.status === 'Conflict' && !verifiedQuotes.has(claimEvidenceKey(f.claim))).map(f => f.claim.id) }
}

function carryEarlierConflicts(previous: Report, findings: Finding[], unmatched: string[]): EarlierConflict[] {
  const currentClaims = new Set(findings.map(f => claimEvidenceKey(f.claim)))
  const earlier = (previous.earlierConflicts ?? [])
    .filter(item => !currentClaims.has(claimEvidenceKey(item.finding.claim)))
  if (!unmatched.length) return earlier
  const { id, number, checkedAt, mode, settings, answers, template } = previous
  const source = { id, number, checkedAt, mode, settings, answers, template }
  return [...earlier, ...previous.findings.filter(finding => unmatched.includes(finding.claim.id)).map(finding => ({ source, finding }))]
}

function announcedInstant(date: NonNullable<Claim['date']>, zone: string, expected: number): number | undefined {
  const named = { hkt: 'Asia/Hong_Kong', 'hong kong time': 'Asia/Hong_Kong', z: 'UTC', gmt: 'UTC', utc: 'UTC' }[zone.toLowerCase()] ?? zone
  const offset = named.match(/^(?:UTC)?([+-])(\d{1,2})(?::(\d{2}))?$/i)
  if (!offset && !validZone(named)) return
  if (offset && (+offset[2] > 23 || +(offset[3] ?? 0) > 59)) return
  const adjustment = offset ? (Number(offset[2]) * 60 + Number(offset[3] ?? 0)) * (offset[1] === '-' ? -60_000 : 60_000) : 0
  const referenceWall = localTime(expected + adjustment, offset ? 'UTC' : named)
  const reference = Date.parse(referenceWall + 'Z')
  const targetYear = Number(referenceWall.slice(0, 4))
  const years = date.year ? [Number(date.year)] : [targetYear - 1, targetYear, targetYear + 1]
  const candidates = years.flatMap(year => {
    const wall = [String(year).padStart(4, '0'), date.month, date.date].join('-') + 'T' + [date.hour, date.minute, date.second].join(':')
    const parsed = Date.parse(wall + 'Z')
    return Number.isFinite(parsed) && new Date(parsed).toISOString().slice(0, 19) === wall
      ? [{ wall, distance: Math.abs(parsed - reference) }] : []
  }).sort((a, b) => a.distance - b.distance)
  if (!candidates.length || candidates[0].distance === candidates[1]?.distance) return
  const instant = localInstant(candidates[0].wall, offset ? 'UTC' : named)
  return instant === undefined ? undefined : instant - adjustment
}

function taskDaysBeforeRedemptionCloses(settings: Settings, eventDays: number) {
  const cutoff = Date.parse(settings.redeem_end_exclusive!)
  if (cutoff >= Date.parse(settings.earn_end_exclusive!)) return { full: eventDays, possible: eventDays }
  if (cutoff <= Date.parse(settings.earn_start!)) return { full: 0, possible: 0 }
  const localCutoff = localTime(cutoff, settings.timezone!)
  const full = calendarDays(settings.earn_start!, localCutoff)
  // The template has one task per local day and no configured time of completion.
  return { full, possible: full + (localCutoff.endsWith('T00:00:00') ? 0 : 1) }
}

function check(claim: Claim, settings: Settings, answers: Answers, claims: Claim[] = [], conditions: SourceQuote[] = []): Finding {
  const { kind, value } = claim
  const paths = kind === 'redeem_start' && settings.redeem_start
    ? dependencies[kind].filter(field => field !== 'earn_start') : dependencies[kind]
  const result = (status: Status, detail: string, extra?: Partial<Finding>): Finding =>
    ({ claim, status, title: labels[kind], detail, fields: paths, ...extra })
  const missing = paths.filter(field => settings[field] === undefined && field !== 'free_sources_complete' && field !== 'redeem_start')
  if (missing.length) return result('Needs Confirmation', 'Supply ' + missing.map(field => '/' + field).join(', ') + ' in revised settings.')
  if (claim.reward && ![settings.reward_name, settings.reward_id].some(name => name && normalizeName(name) === normalizeName(claim.reward!)))
    return result('Needs Confirmation', 'The announced reward could not be matched to the reward in settings.')
  if (claim.currency && !matchesToken(claim.currency, settings.token_id!))
    return result('Needs Confirmation', 'The announcement uses "' + claim.currency + '" while settings identify "' + settings.token_id + '". Confirm they are the same currency.')
  const condition = kind === 'eligibility' ? conditions.find(item => item.scope !== 'reward') : kind === 'reachability' ? conditions[0] : undefined
  if (condition)
    return result('Needs Confirmation', 'The announcement includes a separate condition on line ' + condition.line + ' that the settings template cannot verify.', { condition })
  if (kind === 'earn_start' || kind === 'earn_end_exclusive' || kind === 'redeem_start' || kind === 'redeem_end_exclusive') {
    const date = claim.date!
    if (date.ambiguousMidnight)
      return result('Needs Confirmation', 'The announcement says "midnight". Specify the exact calendar date and use 00:00 with a time zone.')
    const zone = date.zone ?? answers.announcementZone?.value
    if (typeof zone !== 'string') return result('Needs Confirmation', 'Which time zone does the announcement use?', { clarification: 'announcementZone' })
    const expected = Date.parse((kind === 'redeem_start' ? settings.redeem_start ?? settings.earn_start : settings[kind])!)
    const announced = announcedInstant(date, zone, expected)
    if (announced === undefined) return result('Needs Confirmation', 'The announced date and time could not be resolved to a single instant.')
    const delta = (announced - expected) / 3_600_000
    const math = new Date(announced).toISOString() + ' compared with ' + new Date(expected).toISOString()
    return delta === 0
      ? result('Consistent', 'The announcement and settings refer to the same instant.', { math })
      : result('Conflict', 'The announcement is ' + Number(Math.abs(delta).toFixed(4)) + (Math.abs(delta) === 1 ? ' hour ' : ' hours ') +
        (delta > 0 ? 'later' : 'earlier') + ' than settings.', { math })
  }
  if (kind === 'earn_days') {
    const actual = calendarDays(settings.earn_start!, settings.earn_end_exclusive!)
    const startDate = settings.earn_start!.slice(0, 10)
    const endDate = settings.earn_end_exclusive!.slice(0, 10)
    return result(actual === value ? 'Consistent' : 'Conflict',
      'Announcement: ' + value + ' earning days. Settings: ' + actual + ' earning days.',
      { math: endDate + ' − ' + startDate + ' = ' + actual + ' calendar days' })
  }
  if (kind === 'eligibility') {
    const actual = settings.eligible_min_level!
    const consistent = claim.only ? value === actual : value! >= actual
    return result(consistent ? 'Consistent' : 'Conflict', 'Announcement: level ' + value + ' and above' + (claim.only ? ' only' : '') + '. Settings: minimum level ' + actual + '.')
  }
  if (kind === 'max_redemptions' && claim.minimumUses) {
    const actual = settings.max_redemptions!
    return result(actual >= value! ? 'Consistent' : 'Conflict', 'The announcement promises at least ' + value + ' redemptions per player. Settings allow up to ' + actual + '.')
  }
  if (kind !== 'reachability') {
    const actual = settings[kind]!
    return result(actual === value ? 'Consistent' : 'Conflict', 'Announcement: ' + value + '. Settings: ' + actual + '.')
  }
  const eventDays = calendarDays(settings.earn_start!, settings.earn_end_exclusive!)
  const days = claim.allDays ? eventDays : value!
  if (days <= 0 || days > eventDays)
    return result('Conflict', 'The announcement requires ' + days + ' task days. Settings allow ' + eventDays + ' earning days.')
  const eligibility = claims.find(item => item.kind === 'eligibility' && item.value! < settings.eligible_min_level!)
  const playerLevel = claim.level ?? eligibility?.value
  if (playerLevel !== undefined && playerLevel < settings.eligible_min_level!)
    return result('Conflict', 'The announced players start at level ' + playerLevel + ', while settings require level ' + settings.eligible_min_level + '.',
      { related: claim.level === undefined ? eligibility?.id : undefined })
  if (settings.max_redemptions === 0) return result('Conflict', 'Settings allow zero redemptions per player.')
  const dateConflict = claims.find(item => (item.date || (claim.allDays && item.kind === 'earn_days')) &&
    check(item, settings, answers).status !== 'Consistent')
  if (dateConflict)
    return result('Needs Confirmation', 'Resolve the linked timing claim before confirming that players can complete the reward path.', { related: dateConflict.id })
  const taskWindow = taskDaysBeforeRedemptionCloses(settings, eventDays)
  const requiredWindowDays = claim.anyDays ? eventDays : days
  if (requiredWindowDays > taskWindow.possible)
    return result('Conflict', claim.anyDays
      ? 'Some earning days cannot be chosen because they fall after redemption closes.'
      : 'The announcement requires ' + days + ' task days. At most ' + taskWindow.possible + ' earning days are available before redemption closes.')
  if (requiredWindowDays > taskWindow.full)
    return result('Needs Confirmation', 'Redemption closes partway through the last task day needed. Confirm when that day’s task can be completed.')
  const available = settings.initial_tokens! + days * settings.daily_free_tokens!
  const required = settings.reward_cost!
  if (!Number.isSafeInteger(available)) return result('Needs Confirmation', 'Token totals exceed the supported integer range.')
  const shortfall = required - available
  const math = [settings.initial_tokens, '+', days, '×', settings.daily_free_tokens, '=', available].join(' ')
  const amounts = { available, required, math }
  if (shortfall <= 0) return result('Consistent', 'The daily task path supports at least one redemption.', amounts)
  if (settings.free_sources_complete === false)
    return result('Needs Confirmation', 'Settings report incomplete free sources. Upload a revised inventory to check the shortfall.', amounts)
  const confirmed = settings.free_sources_complete ?? answers.freeSources?.value
  if (confirmed !== true) return result('Needs Confirmation', confirmed === false
    ? 'Other applicable free sources exist. Upload settings with the complete inventory.'
    : 'Are all applicable free token sources represented in these settings?',
  { ...amounts, clarification: confirmed === undefined ? 'freeSources' : undefined })
  return result('Conflict', 'Players are ' + shortfall + ' tokens short of the ' + settings.reward_name + '.',
    { ...amounts, title: shortfall + (shortfall === 1 ? ' token short' : ' tokens short'), math: math + ' · ' + required + ' − ' + available + ' = ' + shortfall,
      previewPrice: available > 0 ? available : undefined })
}

export function createReport(input: {
  announcement: string, settings: Settings, extraction: Extraction, mode: Mode,
  previous?: Report, answers?: Answers, number?: number,
}): Report {
  const { announcement, settings, extraction, mode, previous } = input
  const answers = input.answers ?? {}
  const comparison = previous && previous.announcement !== announcement
    ? matchPreviousFindings(previous, extraction.claims, settings) : undefined
  const changedFields = (Object.keys(fields) as Field[]).filter(field => !previous || previous.settings[field] !== settings[field])
  const prior = comparison?.matched ?? new Map(previous?.findings.map(finding => [finding.claim.id, finding]))
  let rechecked = 0
  const findings = extraction.claims.map(claim => {
    const before = prior.get(claim.id)
    const answerChanged = previous && ((dependencies[claim.kind].includes('timezone') &&
      answers.announcementZone?.value !== previous.answers.announcementZone?.value) ||
      (claim.kind === 'reachability' && answers.freeSources?.value !== previous.answers.freeSources?.value))
    const impacted = comparison || !before || answerChanged || changedFields.some(field => dependencies[claim.kind].includes(field) &&
      !(claim.kind === 'redeem_start' && field === 'earn_start' && settings.redeem_start && previous?.settings.redeem_start))
    if (impacted) rechecked++
    const after = impacted ? check(claim, settings, answers, extraction.claims, extraction.conditions)
      : { ...before, change: undefined, previousClaimId: undefined }
    if (!before) {
      if (comparison && after.status === 'Conflict') after.change = 'New Conflict'
      return after
    }
    if (comparison) after.previousClaimId = before.claim.id
    if (before.status === 'Conflict') after.change = after.status === 'Consistent' ? 'Resolved' : 'Still Open'
    else if (after.status === 'Conflict') after.change = 'New Conflict'
    return after
  }).sort((a, b) => {
    const rank = (f: Finding) => (f.status === 'Conflict' ? 0 : f.status === 'Needs Confirmation' ? 2 : 4) + (f.claim.kind === 'reachability' ? 0 : 1)
    return rank(a) - rank(b)
  })
  const warnings = previous && previous.settings.version === settings.version && changedFields.length
    ? ['Settings changed while retaining revision ' + settings.version + '. Verify the source version.'] : []
  const earlierConflicts = previous ? carryEarlierConflicts(previous, findings, comparison?.unmatchedConflicts ?? []) : []
  return { id: randomUUID(), previousId: previous?.id, checkedAt: new Date().toISOString(), number: input.number ?? (previous?.number ?? 0) + 1,
    announcement, settings, findings, gaps: extraction.gaps, mode, answers, changedFields, warnings, rechecked, template: templateVersion,
    conditions: extraction.conditions, announcementChanged: comparison ? true : undefined, unmatchedConflicts: comparison?.unmatchedConflicts,
    earlierConflicts: earlierConflicts.length ? earlierConflicts : undefined }
}

function continueReview(previous: Report, settings: Settings, answers: Answers, number?: number) {
  return createReport({ announcement: previous.announcement, settings, extraction: {
    claims: previous.findings.map(f => f.claim), gaps: previous.gaps, conditions: previous.conditions,
  }, mode: previous.mode, previous, answers, number })
}

export function readRevisionSettings(previous: Report, raw: unknown) {
  const settings = readSettings(raw)
  if (settings.event_id !== previous.settings.event_id) throw new ReviewError('Upload settings for event ID "' + previous.settings.event_id + '".')
  return settings
}

export function revise(previous: Report, raw: unknown, number?: number) {
  const settings = readRevisionSettings(previous, raw)
  matchEvent(previous.announcement, settings)
  const answers = { ...previous.answers }
  const sourceContext: Field[] = ['free_sources_complete', 'initial_tokens', 'daily_free_tokens', 'token_id',
    'eligible_min_level', 'timezone', 'earn_start', 'earn_end_exclusive', 'redeem_start', 'redeem_end_exclusive']
  if (sourceContext.some(field => settings[field] !== previous.settings[field]))
    delete answers.freeSources
  return continueReview(previous, settings, answers, number)
}

export function clarify(previous: Report, kind: Clarification, value: unknown, number?: number) {
  if (!previous.findings.some(f => f.clarification === kind)) throw new ReviewError('There is no active clarification of this type.')
  if (kind === 'announcementZone' ? typeof value !== 'string' || !validZone(value) : typeof value !== 'boolean')
    throw new ReviewError('Choose a supported answer before rechecking.')
  return continueReview(previous, previous.settings, { ...previous.answers, [kind]: { value: value as string | boolean, recordedAt: new Date().toISOString() } }, number)
}

export function preview(report: Report, id: string): Preview {
  const base = report.findings.find(f => f.claim.id === id)
  const price = base?.previewPrice
  if (price === undefined) throw new ReviewError('A price preview is unavailable for this finding.')
  const currentPrice = report.settings.reward_cost!
  const hypothetical = { ...report.settings, reward_cost: price }
  const claims = report.findings.map(f => f.claim)
  return { baseId: report.id, currentPrice, price, effects: report.findings.filter(f => f.fields.includes('reward_cost'))
    .map(before => ({ before, after: check(before.claim, hypothetical, report.answers, claims, report.conditions) })) }
}
