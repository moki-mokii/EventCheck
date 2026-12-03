import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { dirname, resolve } from 'node:path'
import { performance } from 'node:perf_hooks'
import { api } from '../server/api.ts'
import { hasKey } from '../server/deepseek.ts'
import type { Kind } from '../server/claims.ts'
import type { Report, Status } from '../server/review.ts'
import type { Field, Settings } from '../server/settings.ts'

type Expected = { line: number, kind: Kind, status: Status, fields: Field[], math?: string }
type Case = { id: string, group: 'conflict' | 'consistent', announcement: string, overrides?: Partial<Settings>, checks: Expected[] }
type Failure = {
  kind: 'no-verified-claims' | 'execution-failure', httpStatus: number | null, message: string,
  findings?: never, expected?: never, coverageGaps?: never,
}

const destination = process.argv[2]
if (!destination) throw new Error('Usage: pnpm evaluate <result.json>')
if (!hasKey()) throw new Error('Configure the local DeepSeek key before running the live evaluation.')
const fixture = await readFile(new URL('cases.json', import.meta.url))
const { settings: base, cases }: { settings: Settings, cases: Case[] } = JSON.parse(fixture.toString())
const digest = createHash('sha256')
for (const file of ['api.ts', 'claims.ts', 'deepseek.ts', 'review.ts', 'settings.ts'])
  digest.update((await readFile(new URL('../server/' + file, import.meta.url), 'utf8')).replace(/\r\n/g, '\n'))
const engineSha256 = digest.digest('hex')

const server = createServer(api)
await new Promise<void>((ready, reject) => {
  server.once('error', reject)
  server.listen(0, '127.0.0.1', ready)
})
const address = server.address()
if (!address || typeof address === 'string') throw new Error('Could not start the evaluation server.')
const reviewUrl = 'http://127.0.0.1:' + address.port + '/api/review'

function failure(test: Case, outcome: Failure, elapsedMs: number | null) {
  return { id: test.id, group: test.group, elapsedMs, outcome }
}

async function run(test: Case) {
  const settings = { ...base, ...test.overrides }
  const timed = performance.now()
  const response = await fetch(reviewUrl, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ announcement: test.announcement, settings: JSON.stringify(settings) }),
    signal: AbortSignal.timeout(42_000),
  })
  const data = await response.json() as Report | { error: string }
  const elapsedMs = Math.round(performance.now() - timed)
  if ('error' in data) {
    const reason = data.error.startsWith('No verifiable claims were found.') ? 'no-verified-claims' : 'execution-failure'
    return failure(test, { kind: reason, httpStatus: response.status, message: data.error }, elapsedMs)
  }
  const lines = test.announcement.split('\n')
  const findings = data.findings.map(finding => ({
    line: finding.claim.line, kind: finding.claim.kind, status: finding.status, quote: finding.claim.quote,
    settingsVersion: data.settings.version, fields: Object.fromEntries(finding.fields.map(field => [field, data.settings[field]])),
    math: finding.math, detail: finding.detail,
    evidenceValid: finding.claim.quote.length > 0 && lines[finding.claim.line - 1]?.includes(finding.claim.quote) === true &&
      (!finding.condition || lines[finding.condition.line - 1]?.includes(finding.condition.quote) === true) &&
      data.settings.event_id === settings.event_id && data.settings.version === settings.version &&
      finding.fields.every(field => data.settings[field] === settings[field]),
  }))
  const expected = test.checks.map(check => ({
    line: check.line, kind: check.kind, status: check.status,
    matched: findings.some(finding => finding.line === check.line && finding.kind === check.kind &&
      finding.status === check.status && finding.evidenceValid && check.fields.every(field => Object.hasOwn(finding.fields, field)) &&
      (check.math === undefined || finding.math === check.math)),
  }))
  return { id: test.id, group: test.group, elapsedMs, outcome: {
    kind: 'report' as const, findings, expected, coverageGaps: data.gaps,
  } }
}

type Result = Awaited<ReturnType<typeof run>>
const results: Result[] = []
let next = 0
try {
  await Promise.all(Array.from({ length: 3 }, async () => {
    while (next < cases.length) {
      const index = next++
      const test = cases[index]
      results[index] = await run(test).catch(() => failure(test, {
        kind: 'execution-failure', httpStatus: null, message: 'The evaluation could not obtain a review response.',
      }, null))
      const result = results[index]
      console.log(result.id + ' ' + result.outcome.kind + ' ' + (result.outcome.expected?.filter(item => item.matched).length ?? 0) + '/' + test.checks.length)
    }
  }))
} finally {
  await new Promise<void>(ready => server.close(() => ready()))
}

const summary = {
  detectedConflictCases: results.filter(result => result.group === 'conflict' &&
    result.outcome.expected?.some(item => item.status === 'Conflict' && item.matched)).length,
  consistentCasesWithFalseAlarms: results.filter(result => result.group === 'consistent' &&
    result.outcome.findings?.some(item => item.status === 'Conflict')).length,
  completeConsistentCases: results.filter(result => result.group === 'consistent' &&
    result.outcome.expected?.every(item => item.matched) && !result.outcome.findings?.some(item => item.status !== 'Consistent')).length,
  casesWithNeedsConfirmation: results.filter(result => result.outcome.findings?.some(item => item.status === 'Needs Confirmation')).length,
  casesWithCoverageGaps: results.filter(result => result.outcome.coverageGaps?.length).length,
  casesWithoutVerifiedClaims: results.filter(result => result.outcome.kind === 'no-verified-claims').length,
  executionFailures: results.filter(result => result.outcome.kind === 'execution-failure').length,
  findingsWithInvalidEvidence: results.flatMap(result => result.outcome.findings ?? []).filter(item => !item.evidenceValid).length,
}
const resultFile = resolve(destination)
await mkdir(dirname(resultFile), { recursive: true })
await writeFile(resultFile, JSON.stringify({
  timestamp: new Date().toISOString(), model: process.env.DEEPSEEK_MODEL?.trim() || 'deepseek-flash',
  fixtureSha256: createHash('sha256').update(fixture.toString().replace(/\r\n/g, '\n')).digest('hex'),
  engineSha256, summary, cases: results,
}, null, 2) + '\n')
console.log(JSON.stringify(summary))
