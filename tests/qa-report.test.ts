import assert from 'node:assert/strict'
import test from 'node:test'
import { verifyCandidates } from '../server/claims.ts'
import { exampleAnnouncement, exampleSettings } from '../server/examples.ts'
import recordedDemo from '../server/recorded-demo.json' with { type: 'json' }
import { clarify, createReport, preview, revise } from '../server/review.ts'
import type { Report } from '../server/review.ts'
import { replyTo } from '../src/chat.ts'
import { earlierFinding, htmlReport, reportFilename, reviewSummary, textReport } from '../src/qa-report.ts'

function check(announcement: string, previous?: Report) {
  return createReport({
    announcement, previous, settings: exampleSettings,
    extraction: verifyCandidates(announcement, []), mode: 'local',
  })
}

test('recorded demo resolves the remaining price conflict in v3 and links its v2 evidence', () => {
  const [v1, v2, v3] = recordedDemo as Report[]
  assert.deepEqual(recordedDemo.map(report => report.settings.version), ['v1', 'v2', 'v3'])
  assert.equal(v2.previousId, v1.id)
  assert.equal(v3.previousId, v2.id)
  assert.equal(v3.announcementChanged, true)
  assert.equal(v3.settings.reward_cost, 42)
  assert.equal(reviewSummary(v3, v2).label, 'Checked claims consistent')
  assert.deepEqual(v3.findings.map(finding => finding.claim.kind).sort(), v2.findings.map(finding => finding.claim.kind).sort())
  const resolved = v3.findings.filter(finding => finding.change === 'Resolved')
  assert.equal(resolved.length, 1)
  assert.equal(resolved[0].claim.kind, 'reward_cost')
  assert.equal(resolved[0].claim.value, 42)
  assert.equal(earlierFinding(v3, v2, resolved[0])?.claim.value, 50)
})

test('an unmatched earlier conflict survives a settings revision with its original evidence', () => {
  const quote = 'The Starfarer Avatar costs 45 tokens.'
  const v1 = check(quote)
  const v2 = check('Level 10 and above can join.', v1)
  const v3 = revise(v2, JSON.stringify({ ...exampleSettings, version: 'v3' }))
  assert.equal(reviewSummary(v3).label, 'Review needed')
  assert.equal(reviewSummary(v3).conflicts, 0)
  const [earlier] = reviewSummary(v3).earlier
  assert.equal(earlier.source.id, v1.id)
  assert.equal(earlier.source.settings.reward_cost, 50)
  assert.equal(earlier.finding.claim.quote, quote)
  assert.match(htmlReport(v3), /Earlier conflicts without a verified match/)
  assert.match(htmlReport(v3), /Settings v1 · Line 1/)
  assert.match(textReport(v3), /\/reward_cost = 50/)
  assert.deepEqual(replyTo('What still needs attention?', v3, v2, '').links?.map(link => link.reportId), [v1.id])

  const restored = createReport({ ...v3, previous: v3, announcement: quote,
    extraction: verifyCandidates(quote, []), settings: { ...exampleSettings, version: 'v4', reward_cost: 45 } })
  assert.equal(reviewSummary(restored).earlier.length, 0)
  assert.equal(reviewSummary(restored).label, 'Checked claims consistent')
})

test('open coverage and unanswered facts prevent an all-consistent report status', () => {
  const complete = check('Level 10 and above can join.')
  const gap = check('Level 10 and above can join.\nBonus tokens may drop randomly from raids.')
  const pending = check('Earning ends at Dec 8 at 00:00.')
  assert.equal(reviewSummary(complete).label, 'Checked claims consistent')
  assert.equal(reviewSummary(gap).label, 'Review needed')
  assert.equal(reviewSummary(gap).coverage, 1)
  assert.equal(reviewSummary(pending).label, 'Review needed')
  assert.equal(reviewSummary(pending).pending, 1)
})

test('export contains both formal snapshots and excludes a price preview', () => {
  const v1 = check(exampleAnnouncement)
  const reward = v1.findings.find(f => f.claim.kind === 'reachability')!
  assert.equal(preview(v1, reward.claim.id).price, 42)
  assert.match(htmlReport(v1), /The Starfarer Avatar costs 50 tokens\./)
  assert.doesNotMatch(htmlReport(v1), /Preview Only|hypothetical/)
  const v2 = revise(v1, JSON.stringify({ ...exampleSettings, version: 'v2', reward_cost: 42 }))
  const html = htmlReport(v2, v1)
  assert.match(html, /Previous evidence/)
  assert.match(html, /Settings v1/)
  assert.match(html, /Settings v2/)
  assert.match(html, /50 → 42/)
  assert.match(html, /default-src 'none'/)
})

test('report export escapes source text and names, and carries human confirmations', () => {
  const base = check('Earning ends Dec 8 at 00:00.')
  const confirmed = clarify(base, 'announcementZone', 'Asia/Hong_Kong')
  const suspicious = '<img src=x onerror=alert(1)>'
  confirmed.settings = { ...confirmed.settings, event_id: '../starfarer', version: '<v1>', reward_name: suspicious }
  confirmed.findings[0] = { ...confirmed.findings[0], detail: suspicious,
    claim: { ...confirmed.findings[0].claim, quote: suspicious } }
  const html = htmlReport(confirmed)
  assert.match(html, /&lt;img src=x onerror=alert\(1\)&gt;/)
  assert.doesNotMatch(html, /<img|<script/)
  assert.match(html, /Reviewer confirmations/)
  assert.match(html, /Asia\/Hong_Kong/)
  assert.doesNotMatch(reportFilename(confirmed), /\.\.|[<>"\/\\]/)
})
