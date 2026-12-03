import assert from 'node:assert/strict'
import test from 'node:test'
import { verifyCandidates, verifyLocally } from '../server/claims.ts'
import { exampleSettings } from '../server/examples.ts'
import { createReport, revise } from '../server/review.ts'
import type { Report } from '../server/review.ts'
import { readSettings } from '../server/settings.ts'
import type { Settings } from '../server/settings.ts'
import { replyTo } from '../src/chat.ts'

function review(announcement: string, settings: Settings = exampleSettings, previous?: Report) {
  return createReport({ announcement, settings, previous, extraction: verifyCandidates(announcement, []), mode: 'your' })
}

test('changed copy pairs unique claims by subject and links both versions after line numbers move', () => {
  const original = 'Level 10 and above can join.\nThe Starfarer Avatar costs 55 tokens.'
  const v1 = review(original)
  const corrected = 'The Starfarer Avatar costs 42 tokens.\nLevel 10 and above can join.'
  const v2 = review(corrected, { ...exampleSettings, version: 'v2', reward_cost: 42 }, v1)
  const oldPrice = v1.findings.find(f => f.claim.kind === 'reward_cost')!
  const newPrice = v2.findings.find(f => f.claim.kind === 'reward_cost')!
  assert.equal(v2.announcementChanged, true)
  assert.equal(v2.previousId, v1.id)
  assert.equal(v2.rechecked, 2)
  assert.equal(newPrice.change, 'Resolved')
  assert.equal(newPrice.previousClaimId, oldPrice.claim.id)
  assert.equal(newPrice.claim.line, 1)
  assert.equal(oldPrice.claim.line, 2)
  assert.deepEqual(replyTo('What changed?', v2, v1, '').links?.map(link => [link.reportId, link.findingId]), [
    [v1.id, oldPrice.claim.id], [v2.id, newPrice.claim.id],
  ])
  const v3 = revise(v2, JSON.stringify({ ...v2.settings, version: 'v3' }))
  assert.equal(v3.rechecked, 0)
  assert.equal(v3.findings.find(f => f.claim.kind === 'reward_cost')?.previousClaimId, undefined)
})

test('a replaced claim with ambiguous prior matches preserves unresolved evidence for inspection', () => {
  const v1 = review('The Starfarer Avatar costs 51 tokens.\nThe Starfarer Avatar costs 52 tokens.')
  const v2 = review('The Starfarer Avatar costs 50 tokens.', exampleSettings, v1)
  assert.equal(v2.findings.length, 1)
  assert.equal(v2.findings[0].change, undefined)
  assert.equal(v2.findings[0].previousClaimId, undefined)
  assert.deepEqual(v2.unmatchedConflicts, v1.findings.map(finding => finding.claim.id))
  assert.equal(replyTo('What changed?', v2, v1, '').links?.length, 2)
})

test('explicit redemption opening can outlast an earning revision without being rechecked', () => {
  const settings = { ...exampleSettings, redeem_start: '2026-12-02T10:00:00+08:00' }
  const report = review('Redemption opens Dec 2 at 10:00 HKT.', settings)
  const revised = revise(report, JSON.stringify({ ...settings, earn_start: '2026-12-02T00:00:00+08:00', version: 'v2' }))
  assert.equal(revised.rechecked, 0)
  assert.equal(revised.findings[0].status, 'Consistent')
})

test('the redemption opening defaults to the earning start and an empty window is rejected', () => {
  const report = review('Redemption opens Dec 1 at 00:00 HKT.')
  assert.equal(report.findings[0].status, 'Consistent')
  assert.ok(report.findings[0].fields.includes('earn_start'))
  assert.ok(report.findings[0].fields.includes('redeem_start'))
  assert.throws(() => readSettings(JSON.stringify({ ...exampleSettings, redeem_start: exampleSettings.redeem_end_exclusive })), /set it after/)
})

test('settings reject duplicate JSON keys including escaped spellings', () => {
  assert.throws(() => readSettings('{"event_id":"test","version":"v1","reward_cost":8,"reward\\u005fcost":10}'), /reward_cost: remove the duplicate/)
  assert.equal(readSettings(JSON.stringify({ ...exampleSettings, reward_name: 'The "reward_cost" badge' })).reward_name, 'The "reward_cost" badge')
})

test('an offline review flags a separate entry prerequisite while keeping an independent price check', () => {
  const announcement = 'Level 10 and above can join.\nEntry is reserved for players who completed the prologue.\nThe Starfarer Avatar costs 50 tokens.'
  const result = createReport({
    announcement, settings: exampleSettings, mode: 'local', extraction: verifyLocally(announcement),
  })
  const entry = result.findings.find(f => f.claim.kind === 'eligibility')
  assert.equal(entry?.status, 'Needs Confirmation')
  assert.equal(entry?.condition?.quote, 'Entry is reserved for players who completed the prologue.')
  assert.equal(result.findings.find(f => f.claim.kind === 'reward_cost')?.status, 'Consistent')
})
