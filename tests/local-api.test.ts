import assert from 'node:assert/strict'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { Readable } from 'node:stream'
import test from 'node:test'
import { api } from '../server/api.ts'
import { exampleAnnouncement, exampleSettings } from '../server/examples.ts'
import type { Report } from '../server/review.ts'

async function post(path: string, input: object, cookie?: string) {
  const req = Object.assign(Readable.from([Buffer.from(JSON.stringify(input))]), {
    url: path, method: 'POST', headers: { host: 'localhost', 'content-type': 'application/json', cookie },
  })
  let status = 0
  let result: unknown
  let session: string | undefined
  const res = {
    setHeader(name: string, value: string) { if (name === 'Set-Cookie') session = value.split(';')[0] },
    writeHead(code: number) { status = code },
    end(body: string) { result = JSON.parse(body) },
  }
  await api(req as unknown as IncomingMessage, res as unknown as ServerResponse)
  return { status, result, session }
}

test('offline submissions and announcement revisions remain local, including a failed revision', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => { throw new Error('Unexpected provider request') })
  const initial = await post('/api/review', {
    mode: 'local', settings: JSON.stringify(exampleSettings), announcement: 'The Starfarer Avatar costs 45 tokens.',
  })
  assert.equal(initial.status, 200)
  assert.ok(initial.session)
  const v1 = initial.result as Report
  assert.equal(v1.mode, 'local')
  assert.equal(v1.activity?.modelRequests, 0)
  const invalid = await post('/api/revise', {
    reportId: v1.id, announcement: 'Event ID: other\nThe Starfarer Avatar costs 40 tokens.',
  }, initial.session)
  assert.equal(invalid.status, 400)
  const valid = await post('/api/revise', {
    reportId: v1.id, announcement: 'The Starfarer Avatar costs 50 tokens.',
  }, initial.session)
  assert.equal(valid.status, 200)
  const v2 = valid.result as Report
  assert.equal(v2.previousId, v1.id)
  assert.equal(v2.settings.version, v1.settings.version)
  assert.equal(v2.mode, 'local')
  assert.equal(v2.findings[0].change, 'Resolved')
  assert.equal(v2.activity?.modelRequests, 0)
  assert.equal(fetch.mock.callCount(), 0)
})

test('report chat uses scoped evidence from the current session and validates model citations', async t => {
  const originalKey = process.env.DEEPSEEK_API_KEY
  process.env.DEEPSEEK_API_KEY = 'test-key'
  t.after(() => {
    if (originalKey === undefined) delete process.env.DEEPSEEK_API_KEY
    else process.env.DEEPSEEK_API_KEY = originalKey
  })
  let evidenceIds = ['E1', 'E2']
  const fetch = t.mock.method(globalThis, 'fetch', async (..._args: Parameters<typeof globalThis.fetch>) => Response.json({
    choices: [{ finish_reason: 'tool_calls', message: { tool_calls: [{ function: {
      name: 'answer_report_question', arguments: JSON.stringify({ answer: '奖励现在可兑换。', evidence_ids: evidenceIds }),
    } }] } }],
  }))
  const initial = await post('/api/review', {
    mode: 'local', settings: JSON.stringify(exampleSettings), announcement: exampleAnnouncement,
  })
  assert.equal(initial.status, 200)
  const v1 = initial.result as Report
  const revised = await post('/api/revise', {
    reportId: v1.id, settings: JSON.stringify({ ...exampleSettings, version: 'v2', reward_cost: 42 }),
  }, initial.session)
  assert.equal(revised.status, 200)
  const v2 = revised.result as Report
  const scope = v2.findings.find(finding => finding.claim.kind === 'reachability')?.claim.id
  assert.ok(scope)
  const question = '为什么这个奖励现在可以兑换？'
  const request = { reportId: v2.id, scope, question, priorQuestion: '奖励有缺口吗？' }

  assert.equal((await post('/api/report-chat', request)).status, 409)
  assert.equal((await post('/api/report-chat', { ...request, reportId: v1.id }, initial.session)).status, 409)
  assert.equal((await post('/api/report-chat', { ...request, scope: 'unknown' }, initial.session)).status, 400)
  assert.equal(fetch.mock.callCount(), 0)
  const answer = await post('/api/report-chat', request, initial.session)
  assert.equal(answer.status, 200)
  const sent = JSON.parse(String(fetch.mock.calls[0].arguments[1]?.body))
  const evidence = JSON.parse(sent.messages[1].content)
  assert.equal(evidence.question, question)
  assert.equal(evidence.priorQuestion, request.priorQuestion)
  assert.equal(evidence.current.findings.length, 1)
  assert.equal(evidence.current.findings[0].settings.reward_cost, '42')
  assert.equal(evidence.previous.findings[0].settings.reward_cost, '50')
  assert.equal(evidence.current.announcement, undefined)
  assert.deepEqual(answer.result, {
    text: '奖励现在可兑换。',
    links: [
      { reportId: v2.id, findingId: scope, label: 'Report 2 · v2 · Reward reachability · Line 3' },
      { reportId: v1.id, findingId: scope, label: 'Report 1 · v1 · 8 tokens short · Line 3' },
    ],
  })
  evidenceIds = ['unknown']
  assert.equal((await post('/api/report-chat', request, initial.session)).status, 502)
  assert.equal(fetch.mock.callCount(), 3)
})
