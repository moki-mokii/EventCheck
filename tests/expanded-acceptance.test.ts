import assert from 'node:assert/strict'
import test from 'node:test'
import expanded from '../evaluation/expanded-cases.json' with { type: 'json' }
import holdout from '../evaluation/holdout-cases.json' with { type: 'json' }
import schedules from '../evaluation/schedule-cases.json' with { type: 'json' }
import { verifyCandidates } from '../server/claims.ts'
import { createReport } from '../server/review.ts'
import { readSettings } from '../server/settings.ts'
import type { Field } from '../server/settings.ts'

for (const suite of [expanded, holdout, schedules]) {
  for (const item of suite.cases) {
    test('locally verify supported wording · ' + item.id, () => {
      const raw = { ...suite.settings, ...('overrides' in item ? item.overrides : undefined) }
      if ('omit' in item) for (const field of item.omit ?? []) Reflect.deleteProperty(raw, field)
      const settings = readSettings(JSON.stringify(raw))
      const lines = item.announcement.split('\n')
      const extraction = verifyCandidates(item.announcement, [])
      const report = createReport({ announcement: item.announcement, settings, extraction, mode: 'your' })
      assert.equal(report.findings.length, item.checks.length)
      for (const check of item.checks) {
        const finding = report.findings.find(f => f.claim.line === check.line && f.claim.kind === check.kind)
        assert.ok(finding, 'missing finding for ' + check.kind)
        assert.ok(lines[check.line - 1].includes(finding.claim.quote))
        assert.equal(finding.claim.sourceMethod, 'local')
        assert.equal(finding.status, check.status)
        assert.ok(check.fields.every(field => finding.fields.includes(field as Field)))
        if ('math' in check) assert.equal(finding.math, check.math)
        if ('conditionLine' in check) {
          assert.equal(finding.condition?.line, check.conditionLine)
          assert.equal(finding.condition?.quote, lines[check.conditionLine! - 1])
        }
        if ('previewPrice' in check) assert.equal(finding.previewPrice ?? null, check.previewPrice)
        if ('clarification' in check) assert.equal(finding.clarification, check.clarification)
      }
    })
  }
}
