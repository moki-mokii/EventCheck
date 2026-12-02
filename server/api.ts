import { randomUUID } from 'node:crypto'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { extractClaims, hasKey } from './deepseek.ts'
import { exampleAnnouncement, exampleSettings } from './examples.ts'
import recordedDemo from './recorded-demo.json' with { type: 'json' }
import { clarify, createReport, preview, revise } from './review.ts'
import type { Report } from './review.ts'
import { fields, matchEvent, readSettings, ReviewError, templateVersion } from './settings.ts'

type Session = { reports: Map<string, Report>, active: string | undefined, number: number, busy: boolean, touched: number }
const sessions = new Map<string, Session>()
const maxHistory = 40

function getSession(req: IncomingMessage, res: ServerResponse) {
  const now = Date.now()
  for (const [id, session] of sessions) {
    if (!session.busy && now - session.touched > 8 * 60 * 60_000) sessions.delete(id)
  }
  const token = req.headers.cookie?.match(/(?:^|;\s*)eventcheck=([0-9a-f-]{36})(?:;|$)/)?.[1]
  const existing = token && sessions.get(token)
  if (existing) { existing.touched = now; return existing }
  if (sessions.size >= 50) throw new ReviewError('Too many local sessions. Restart EventCheck and try again.', 503)
  const id = randomUUID()
  const session: Session = { reports: new Map(), active: undefined, number: 0, busy: false, touched: now }
  sessions.set(id, session)
  res.setHeader('Set-Cookie', 'eventcheck=' + id + '; Path=/; HttpOnly; SameSite=Strict')
  return session
}

function send(res: ServerResponse, status: number, data: unknown) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' })
  res.end(JSON.stringify(data))
}

async function body(req: IncomingMessage) {
  if (req.headers['content-type']?.split(';')[0] !== 'application/json') throw new ReviewError('Use application/json.', 415)
  const capacity = 160_000
  if (Number(req.headers['content-length']) > capacity) throw new ReviewError('The submitted materials are too large.', 413)
  let size = 0
  const chunks: Buffer[] = []
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length
    if (size > capacity) { req.resume(); throw new ReviewError('The submitted materials are too large.', 413) }
    chunks.push(chunk)
  }
  try {
    const value = JSON.parse(Buffer.concat(chunks).toString('utf8'))
    if (value && typeof value === 'object' && !Array.isArray(value)) return value
  } catch { /* Return the same validation error for malformed JSON. */ }
  throw new ReviewError('Expected a valid JSON object.')
}

export async function api(req: IncomingMessage, res: ServerResponse) {
  try {
    if (!/^(127\.0\.0\.1|localhost|\[::1\])(?::\d+)?$/i.test(req.headers.host ?? ''))
      throw new ReviewError('Use the localhost URL to access EventCheck.', 403)
    if (req.headers.origin && req.headers.origin !== 'http://' + req.headers.host)
      throw new ReviewError('Open EventCheck from its local workbench URL.', 403)
    const route = (req.url ?? '').split('?')[0]
    if (req.method === 'GET' && route === '/api/bootstrap') {
      const session = getSession(req, res)
      return send(res, 200, { configured: hasKey(), templateVersion, fields, exampleSettings, exampleAnnouncement,
        reports: [...session.reports.values()], active: session.active })
    }
    if (req.method === 'GET' && route === '/api/demo') return send(res, 200, recordedDemo)
    if (req.method !== 'POST') throw new ReviewError('Unknown workbench action.', 404)
    const input = await body(req)
    if (route === '/api/validate') return send(res, 200, readSettings(input.settings))
    const session = getSession(req, res)
    const base = typeof input.reportId === 'string' ? session.reports.get(input.reportId) : undefined
    if (route === '/api/preview') {
      if (!base || base.id !== session.active) throw new ReviewError('Switch to the current report to preview a price.', 409)
      return send(res, 200, preview(base, input.findingId))
    }
    if (!['/api/review', '/api/revise', '/api/clarify'].includes(route)) throw new ReviewError('Unknown workbench action.', 404)
    if (session.busy) throw new ReviewError('A review is already running in this session.', 409)
    const number = session.number + 1
    session.busy = true
    try {
      let report: Report
      if (route === '/api/review') {
        const sample = input.mode === 'sample'
        const announcement = sample ? exampleAnnouncement : input.announcement
        const settings = readSettings(sample ? JSON.stringify(exampleSettings) : input.settings)
        if (typeof announcement !== 'string' || !announcement.trim() || announcement.length > 20_000)
          throw new ReviewError('Enter an English announcement of 1 to 20,000 characters.')
        matchEvent(announcement, settings)
        const extraction = await extractClaims(announcement)
        if (!extraction.claims.length) throw new ReviewError('No verifiable claims were found. ' + extraction.gaps.join(' '), 422)
        report = createReport({ announcement, settings, extraction, mode: sample ? 'sample' : 'your', number })
      } else {
        if (!base || base.id !== session.active) throw new ReviewError('Switch to the current report to recheck.', 409)
        if (route === '/api/revise') report = revise(base, input.settings, number)
        else if (input.kind === 'announcementZone' || input.kind === 'freeSources') report = clarify(base, input.kind, input.value, number)
        else throw new ReviewError('Unknown clarification.')
      }
      session.active = report.id
      session.number = number
      session.reports.set(report.id, report)
      if (session.reports.size > maxHistory) session.reports.delete(session.reports.keys().next().value!)
      return send(res, 200, report)
    } finally {
      session.busy = false
    }
  } catch (error) {
    if (error instanceof ReviewError) return send(res, error.status, { error: error.message })
    return send(res, 500, { error: 'EventCheck could not complete this action.' })
  }
}
