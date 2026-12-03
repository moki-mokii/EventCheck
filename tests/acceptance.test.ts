import assert from 'node:assert/strict'
import test from 'node:test'
import fixture from '../evaluation/cases.json' with { type: 'json' }
import { verifyCandidates } from '../server/claims.ts'
import { createReport } from '../server/review.ts'
import { readSettings } from '../server/settings.ts'
import type { Field } from '../server/settings.ts'

for (const item of fixture.cases) {
  test('local evidence and rules · ' + item.id, () => {
    const settings = readSettings(JSON.stringify({ ...fixture.settings, ...item.overrides }))
    const lines = item.announcement.split('\n')
    const candidates = item.checks.map(check => ({ line: check.line, kind: check.kind, quote: lines[check.line - 1] }))
    const extraction = verifyCandidates(item.announcement, candidates)
    const report = createReport({ announcement: item.announcement, settings, extraction, mode: 'your' })
    assert.deepEqual(report.gaps, [])
    assert.equal(report.findings.length, item.checks.length)
    for (const check of item.checks) {
      const finding = report.findings.find(f => f.claim.line === check.line && f.claim.kind === check.kind)
      assert.ok(finding, 'missing finding for ' + check.kind)
      assert.equal(finding.claim.quote, lines[check.line - 1])
      assert.equal(finding.status, check.status)
      assert.ok(check.fields.every(field => finding.fields.includes(field as Field)))
      if ('math' in check) assert.equal(finding.math, check.math)
    }
  })
}
