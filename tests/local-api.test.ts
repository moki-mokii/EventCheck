import assert from 'node:assert/strict'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { Readable } from 'node:stream'
import test from 'node:test'
import { api } from '../server/api.ts'
import { exampleSettings } from '../server/examples.ts'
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
