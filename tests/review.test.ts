import assert from 'node:assert/strict'
import test from 'node:test'
import { exampleAnnouncement, exampleKinds, exampleSettings } from '../server/examples.ts'
import { verifyCandidates } from '../server/claims.ts'
import type { Kind } from '../server/claims.ts'
import { clarify, createReport, preview, revise } from '../server/review.ts'
import type { Report } from '../server/review.ts'
import { matchEvent, readSettings } from '../server/settings.ts'
import type { Settings } from '../server/settings.ts'
import { replyTo } from '../src/chat.ts'

const reach = 'Complete the daily tasks on all seven event days to redeem the Starfarer Avatar for free.'
const price = 'The Starfarer Avatar costs 50 tokens.'
const deadline = 'Earning ends on Dec 8 at 00:00.'
const eligibility = 'Level 10 and above can join.'

function review(overrides: Partial<Settings> = {}, lines = [reach, price], kinds: (Kind | undefined)[] = ['reachability', 'reward_cost']) {
  const settings = readSettings(JSON.stringify({ ...exampleSettings, ...overrides }))
  const announcement = lines.join('\n')
  const extraction = verifyCandidates(announcement, lines.flatMap((quote, index) =>
    kinds[index] ? [{ kind: kinds[index], quote, line: index + 1 }] : []))
  return createReport({ settings, announcement, extraction, mode: 'your' })
}
const find = (report: Report, kind: Kind) => report.findings.find(f => f.claim.kind === kind)!

test('42 available, 8 short; preview exposes a price conflict and preserves the original', () => {
  const v1 = review()
  const f = find(v1, 'reachability')
  assert.equal(f.available, 42)
  assert.equal(f.title, '8 tokens short')
  const plan = preview(v1, f.claim.id)
  assert.deepEqual(plan.effects.map(({ after }) => [after.claim.kind, after.status]), [['reachability', 'Consistent'], ['reward_cost', 'Conflict']])
  assert.equal(v1.settings.reward_cost, 50)
  assert.equal(find(v1, 'reward_cost').status, 'Consistent')
})

test('recheck reuses unaffected claims and links the actual new and resolved conflicts', () => {
  const v1 = review({}, [reach, price, eligibility], ['reachability', 'reward_cost', 'eligibility'])
  const v2 = revise(v1, JSON.stringify({ ...exampleSettings, version: 'v2', reward_cost: 42 }))
  assert.equal(v2.rechecked, 2)
  assert.equal(v2.previousId, v1.id)
  assert.equal(find(v2, 'reachability').change, 'Resolved')
  assert.equal(find(v2, 'reward_cost').change, 'New Conflict')
  assert.equal(find(v2, 'eligibility').status, 'Consistent')
  const reply = replyTo('What changed in v2?', v2, v1, '')
  assert.ok(reply.links?.some(link => link.reportId === v1.id))
  assert.ok(reply.links?.some(link => link.reportId === v2.id))
})

test('without a price promise, revising to 42 produces a clean report', () => {
  const v1 = review({}, [reach], ['reachability'])
  const v2 = revise(v1, JSON.stringify({ ...exampleSettings, version: 'v2', reward_cost: 42 }))
  assert.equal(find(v2, 'reachability').change, 'Resolved')
  assert.ok(v2.findings.every(f => f.status === 'Consistent'))
})

test('non-sample phrasing and price 43 compute an actual one-token shortfall', () => {
  const v1 = review({ reward_cost: 43 }, ['After completing daily missions on all seven days, players can claim the Starfarer Avatar for free.'], ['reachability'])
  assert.equal(find(v1, 'reachability').title, '1 token short')
  assert.equal(find(v1, 'reachability').required, 43)
})

test('missing free sources affects the shortfall and preserves a supported price finding', () => {
  const v1 = review({ free_sources_complete: undefined })
  assert.equal(find(v1, 'reachability').clarification, 'freeSources')
  assert.equal(find(v1, 'reachability').previewPrice, undefined)
  assert.equal(find(v1, 'reward_cost').status, 'Consistent')
  assert.equal(find(clarify(v1, 'freeSources', true), 'reachability').status, 'Conflict')
  assert.equal(find(clarify(v1, 'freeSources', false), 'reachability').status, 'Needs Confirmation')
  assert.equal(find(review({ free_sources_complete: false }), 'reachability').clarification, undefined)
  assert.equal(find(review({ free_sources_complete: undefined, reward_cost: 42 }), 'reachability').status, 'Consistent')
})

test('eligibility uses an inclusive promise unless the announcement excludes lower levels', () => {
  assert.equal(find(review({ eligible_min_level: 8 }, [eligibility], ['eligibility']), 'eligibility').status, 'Consistent')
  assert.equal(find(review({ eligible_min_level: 8 }, ['Only level 10 and above can join.'], ['eligibility']), 'eligibility').status, 'Conflict')
  const v1 = review({ eligible_min_level: 15 }, [eligibility, reach], ['eligibility', 'reachability'])
  assert.equal(find(v1, 'eligibility').status, 'Conflict')
  assert.equal(find(v1, 'reachability').previewPrice, undefined)
  assert.equal(find(v1, 'reachability').related, find(v1, 'eligibility').claim.id)
})

test('zero tokens and no redemption slots cannot offer a price preview', () => {
  for (const change of [{ daily_free_tokens: 0 }, { max_redemptions: 0 }])
    assert.equal(find(review(change), 'reachability').previewPrice, undefined)
})

test('deferred announcement time zone stays pending and different choices recheck the right instant', () => {
  const v1 = review({}, [deadline, price, reach], ['earn_end_exclusive', 'reward_cost', 'reachability'])
  assert.equal(find(v1, 'earn_end_exclusive').status, 'Needs Confirmation')
  assert.equal(find(v1, 'reachability').previewPrice, undefined)
  const hongKong = clarify(v1, 'announcementZone', 'Asia/Hong_Kong')
  assert.equal(find(hongKong, 'earn_end_exclusive').status, 'Consistent')
  assert.equal(find(hongKong, 'reachability').previewPrice, 42)
  assert.equal(hongKong.rechecked, 2)
  assert.match(find(clarify(v1, 'announcementZone', 'UTC'), 'earn_end_exclusive').detail, /8 hours later/)
  const sameInstant = review({}, ['Earning ends at 2026-12-07T16:00:00Z.'], ['earn_end_exclusive'])
  assert.equal(find(sameInstant, 'earn_end_exclusive').status, 'Consistent')
})

test('template validates cross-month and DST days, past dates, offsets and numeric types', () => {
  assert.doesNotThrow(() => readSettings(JSON.stringify({ ...exampleSettings, timezone: 'America/New_York',
    earn_start: '2026-10-28T00:00:00-04:00', earn_end_exclusive: '2026-11-04T00:00:00-05:00', redeem_end_exclusive: '2026-11-05T00:00:00-05:00' })))
  assert.throws(() => readSettings('{oops'), /Invalid JSON/)
  assert.throws(() => readSettings(JSON.stringify({ ...exampleSettings, daily_free_tokens: '6' })), /daily_free_tokens/)
  assert.throws(() => readSettings(JSON.stringify({ ...exampleSettings, earn_start: '2026-02-30T00:00:00+08:00' })), /valid timestamp/)
  assert.throws(() => readSettings(JSON.stringify({ ...exampleSettings, earn_start: '2026-12-01T00:00:00Z' })), /offset/)
  assert.throws(() => matchEvent('Event ID: other-event', exampleSettings), /differs/)
})

test('model suggestions cannot truncate conditions, change values, or cite the wrong line', () => {
  const announcement = reach.slice(0, -1) + ' if you buy the premium pass.\n' + price
  const result = verifyCandidates(announcement, [
    { kind: 'reachability', quote: reach.slice(0, -1), line: 1 },
    { kind: 'reward_cost', quote: price.replace('50', '42'), line: 2 },
    { kind: 'reward_cost', quote: price, line: 1 },
    { kind: 'reward_cost', quote: price, line: 2 },
  ])
  assert.equal(result.claims.length, 1)
  assert.equal(result.claims[0].value, 50)
  assert.ok(result.gaps.length > 0)
})

test('same version revisions get a new snapshot and failed revisions leave the previous report intact', () => {
  const v1 = review()
  assert.throws(() => revise(v1, '*'), /Invalid JSON/)
  const next = revise(v1, JSON.stringify({ ...exampleSettings, reward_cost: 42 }))
  assert.notEqual(next.id, v1.id)
  assert.equal(next.settings.version, v1.settings.version)
  assert.equal(next.warnings.length, 1)
  assert.equal(v1.settings.reward_cost, 50)
})

test('read-only chat routes local intents and rejects directions outside the report', () => {
  const v1 = review()
  assert.match(replyTo('Where did the 42 come from?', v1, undefined, '').text, /0 \+ 7 × 6 = 42/)
  assert.equal(replyTo('Would 42 tokens fix it?', v1, undefined, '').action?.kind, 'preview')
  assert.equal(replyTo('Show me the evidence.', v1, undefined, '').choices?.length, 2)
  assert.equal(replyTo('Set the price to 42', v1, undefined, '').action?.kind, 'revise')
  assert.match(replyTo('What changed in v2?', v1, undefined, '').text, /You are viewing v1/)
  assert.match(replyTo('Could you predict DAU?', v1, undefined, '').text, /Ask about outstanding findings/)
})

test('all eight sample candidates resolve to the exact original lines', () => {
  const result = verifyCandidates(exampleAnnouncement, exampleAnnouncement.split('\n').slice(1)
    .map((quote, index) => ({ quote, line: index + 2, kind: exampleKinds[index] })))
  assert.equal(result.claims.length, 8)
  assert.deepEqual(result.gaps, [])
})

test('a separate paid prerequisite keeps eligibility and reachability pending through revision', () => {
  const condition = 'Players must own a Premium Pass.'
  const line = 'The Starfarer Avatar costs 42 tokens.'
  const v1 = review({ reward_cost: 42 }, [eligibility, reach, condition, line], ['eligibility', 'reachability', undefined, 'reward_cost'])
  const expected = { line: 3, quote: condition }
  assert.deepEqual(find(v1, 'eligibility').condition, expected)
  assert.equal(find(v1, 'eligibility').status, 'Needs Confirmation')
  assert.equal(find(v1, 'reachability').status, 'Needs Confirmation')
  assert.equal(find(v1, 'reachability').previewPrice, undefined)
  assert.equal(find(v1, 'reward_cost').status, 'Consistent')
  const v2 = revise(v1, JSON.stringify({ ...exampleSettings, version: 'v2', reward_cost: 20 }))
  assert.equal(find(v2, 'reachability').status, 'Needs Confirmation')
  assert.deepEqual(find(v2, 'reachability').condition, expected)
  assert.equal(find(v2, 'reward_cost').status, 'Conflict')
})

test('the nearest year stays ambiguous when DST gives an announced local time two instants', () => {
  const settings = {
    timezone: 'America/New_York',
    earn_start: '2026-10-28T00:00:00-04:00',
    earn_end_exclusive: '2026-11-04T00:00:00-05:00',
    redeem_end_exclusive: '2026-11-04T10:00:00-05:00',
  }
  const report = review(settings, ['Redemption closes on Nov 1 at 01:30 America/New_York.'], ['redeem_end_exclusive'])
  const f = find(report, 'redeem_end_exclusive')
  assert.equal(f.status, 'Needs Confirmation')
  assert.equal(f.math, undefined)
})

test('unsupported month spellings and qualified token rewards stay in coverage gaps', () => {
  const lines = ['Earning starts on Decoy 1 at 00:00 HKT.', 'Each completed daily task awards up to 6 tokens.']
  const report = review({}, lines, ['earn_start', 'daily_free_tokens'])
  assert.deepEqual(report.findings, [])
  assert.ok(report.gaps.some(gap => gap.startsWith('Line 1')))
  assert.ok(report.gaps.some(gap => gap.startsWith('Line 2')))
})

test('a model can flag an evidence-bound reward prerequisite without blocking unrelated checks', () => {
  const quote = 'Redemption is reserved for players who completed Chapter Two.'
  const announcement = [eligibility, reach, quote, price].join('\n')
  const extraction = verifyCandidates(announcement, [], [
    { line: 3, quote, scope: 'reward' },
    { line: 2, quote, scope: 'entry' },
    { line: 3, quote: 'Redemption is reserved for players.', scope: 'reward' },
  ])
  const v1 = createReport({ announcement, settings: exampleSettings, extraction, mode: 'your' })
  assert.deepEqual(v1.conditions, [{ line: 3, quote, scope: 'reward' }])
  assert.equal(find(v1, 'eligibility').status, 'Consistent')
  assert.equal(find(v1, 'reachability').status, 'Needs Confirmation')
  assert.equal(find(v1, 'reachability').previewPrice, undefined)
  const v2 = revise(v1, JSON.stringify({ ...exampleSettings, version: 'v2', reward_cost: 42 }))
  assert.equal(find(v2, 'reward_cost').status, 'Conflict')
  assert.equal(find(v2, 'reachability').condition?.quote, quote)
})

test('a model-proposed entry prerequisite also blocks a claim about reaching a reward', () => {
  const quote = 'Entry is reserved for players who completed the prologue.'
  const announcement = [eligibility, quote, reach, price].join('\n')
  const report = createReport({ announcement, settings: exampleSettings, mode: 'your',
    extraction: verifyCandidates(announcement, [], [{ line: 2, quote, scope: 'entry' }]) })
  assert.equal(find(report, 'eligibility').condition?.quote, quote)
  assert.equal(find(report, 'reachability').status, 'Needs Confirmation')
  assert.equal(find(report, 'reward_cost').status, 'Consistent')
})
