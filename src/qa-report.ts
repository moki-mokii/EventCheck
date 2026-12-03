import type { EarlierConflict, EvidenceSource, Finding, Mode, Report, ReviewActivity, Status } from '../server/review.ts'
import type { Field, Settings } from '../server/settings.ts'

export const modeLabel: Record<Mode, string> = {
  your: 'Your Review', sample: 'Sample · Live Check', local: 'Local Review', demo: 'Recorded Demo',
}
export const activityLabel: Record<ReviewActivity['action'], string> = {
  live: 'Initial review', local: 'Local rules review', revision: 'Settings recheck',
  materials: 'Announcement recheck', clarification: 'Clarification recheck',
}

export function displayedSetting(settings: Settings, field: Field) {
  if (field === 'redeem_start' && settings[field] === undefined && settings.earn_start)
    return 'Defaults to /earn_start (' + settings.earn_start + ')'
  return String(settings[field] ?? 'Missing')
}

export function earlierFinding(report: Report, previous: Report | undefined, finding: Finding) {
  const id = report.announcementChanged ? finding.previousClaimId : finding.claim.id
  return previous?.findings.find(item => item.claim.id === id)
}

export function getEarlierConflicts(report: Report, previous?: Report): EarlierConflict[] {
  if (report.earlierConflicts) return report.earlierConflicts
  if (!previous || !report.unmatchedConflicts?.length) return []
  return previous.findings.filter(f => report.unmatchedConflicts?.includes(f.claim.id)).map(finding => ({ source: previous, finding }))
}

export function reviewSummary(report: Report, previous?: Report) {
  const conflicts = report.findings.filter(item => item.status === 'Conflict').length
  const pending = report.findings.filter(item => item.status === 'Needs Confirmation').length
  const consistent = report.findings.length - conflicts - pending
  const earlier = getEarlierConflicts(report, previous)
  const coverage = report.gaps.length
  const status = conflicts
    ? { tone: 'error', label: 'Conflicts found' }
    : pending || earlier.length || coverage || report.warnings.length || !consistent
      ? { tone: 'warning', label: 'Review needed' }
      : { tone: 'working', label: 'Checked claims consistent' }
  return { conflicts, pending, consistent, earlier, coverage, ...status }
}

function activityText(report: Report) {
  if (!report.activity) return undefined
  const { action, model, modelRequests, elapsedMs } = report.activity
  return activityLabel[action] + ' · ' + (model ? model + ' · ' : '') +
    modelRequests + ' model request' + (modelRequests === 1 ? '' : 's') + ' · ' +
    report.rechecked + ' of ' + report.findings.length + ' checks run · ' + (elapsedMs / 1000).toFixed(2) + ' s'
}

function confirmationTexts(report: EvidenceSource) {
  return Object.entries(report.answers).map(([kind, answer]) =>
    (kind === 'announcementZone' ? 'Announcement time zone' : 'Free sources complete') +
    ' · ' + String(answer.value) + ' · ' + answer.recordedAt)
}

function evidenceText(source: EvidenceSource, finding: Finding) {
  return [
    'Report ' + source.number + ' · Settings ' + source.settings.version + ' · Line ' + finding.claim.line,
    finding.claim.quote,
    ...(finding.condition ? ['Condition on line ' + finding.condition.line + ' · ' + finding.condition.quote] : []),
    ...finding.fields.map(field => '/' + field + ' = ' + displayedSetting(source.settings, field)),
    ...(finding.math ? [finding.math] : []),
  ]
}

export function textReport(report: Report, previous?: Report) {
  const summary = reviewSummary(report, previous)
  const activity = activityText(report)
  return [
    'EventCheck QA Report',
    report.settings.event_id + ' · Settings ' + report.settings.version + ' · Report ' + report.number,
    modeLabel[report.mode] + ' · ' + report.template + ' · ' + report.checkedAt,
    'Snapshot ' + report.id,
    summary.label + ' · ' + summary.conflicts + ' current conflicts · ' + summary.pending + ' awaiting confirmation' +
      (summary.earlier.length ? ' · ' + summary.earlier.length + ' earlier conflicts' : ''),
    ...(activity ? [activity] : []),
    ...confirmationTexts(report).map(answer => 'Reviewer confirmation · ' + answer),
    ...report.warnings.map(note => 'Version note · ' + note),
    ...report.findings.flatMap(f => ['', f.status + ' · ' + f.title + (f.change ? ' · ' + f.change : ''), f.detail, ...evidenceText(report, f)]),
    ...summary.earlier.flatMap(({ source, finding }) =>
      ['', 'Earlier conflict without a verified match · ' + finding.title, finding.detail, ...evidenceText(source, finding)]),
    ...report.gaps.map(gap => 'Coverage · ' + gap),
  ].join('\n')
}

function escapeHtml(value: string) {
  const entities: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }
  return value.replace(/[&<>"']/g, char => entities[char])
}

function evidenceHtml(source: EvidenceSource, finding: Finding) {
  return `<p class="meta">Report ${source.number} · Settings ${escapeHtml(source.settings.version)} · Line ${finding.claim.line}</p>
    <blockquote>${escapeHtml(finding.claim.quote)}</blockquote>
    ${finding.condition ? `<p class="meta">Additional condition · Line ${finding.condition.line}</p>
      <blockquote>${escapeHtml(finding.condition.quote)}</blockquote>` : ''}
    <dl>${finding.fields.map(field => `<div><dt>/${escapeHtml(field)}</dt><dd>${escapeHtml(displayedSetting(source.settings, field))}</dd></div>`).join('')}</dl>
    ${finding.math ? `<p><strong>Calculation</strong> · <code>${escapeHtml(finding.math)}</code></p>` : ''}`
}

function listSection(title: string, entries: string[]) {
  return entries.length
    ? `<section><h2>${title}</h2><ul>${entries.map(entry => `<li>${escapeHtml(entry)}</li>`).join('')}</ul></section>`
    : ''
}

const findingTone: Record<Status, string> = { Consistent: 'working', Conflict: 'error', 'Needs Confirmation': 'warning' }

export function htmlReport(report: Report, previous?: Report) {
  const summary = reviewSummary(report, previous)
  const heading = escapeHtml(report.settings.reward_name ?? report.settings.event_id)
  const activity = activityText(report)
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>EventCheck QA Report · ${heading}</title>
<style>
body{margin:0;background:#f1f5f1;color:#20342b;font:16px/1.55 system-ui,sans-serif}
main{max-width:900px;margin:auto;padding:32px 20px 56px}
header,article,section{background:#fff;border:1px solid #d5e0d8;border-radius:10px;padding:18px 22px;margin-bottom:14px}
section>article{padding:13px 16px;margin:12px 0}h1,h2,h3,h4,p{margin:.3em 0 .6em}
h1{font-size:clamp(24px,5vw,42px)}h2{font-size:22px}h3{font-size:19px}h4{font-size:16px}
.meta{color:#425a4f;font-size:.9em}.state{display:inline-block;padding:3px 9px;border-radius:6px;font-weight:700}
.error{background:#fae8e0;color:#793335}.warning{background:#fbefcf;color:#69491b}.working{background:#e1f2e8;color:#1c573b}
blockquote{margin:7px 0 12px;padding:7px 12px;border-left:3px solid #789486;background:#eff5ef;white-space:pre-wrap}
dl>div{display:flex;gap:12px;border-bottom:1px solid #e2ebe4;padding:4px 0}dt{font-family:monospace;width:42%}dd{flex:1;min-width:0;margin:0}
dt,blockquote,dd,.meta{overflow-wrap:anywhere}@media print{main{padding:0}article{break-inside:avoid}body{background:#fff}}
</style></head>
<body><main>
<header><p class="meta">EventCheck QA Report · ${escapeHtml(modeLabel[report.mode])}</p><h1>${heading}</h1>
<p>${escapeHtml(report.settings.event_id)} · Settings ${escapeHtml(report.settings.version)} · Report ${report.number}</p>
<p class="meta">${escapeHtml(report.template)} · ${escapeHtml(report.checkedAt)} · Snapshot ${escapeHtml(report.id)}</p>
<p class="state ${summary.tone}">${escapeHtml(summary.label)}</p>
<p>${summary.conflicts} current conflicts · ${summary.pending} awaiting confirmation · ${summary.consistent} consistent · ${summary.coverage} coverage gaps
${summary.earlier.length ? ' · ' + summary.earlier.length + ' earlier conflict' + (summary.earlier.length === 1 ? '' : 's') : ''}</p>
${activity ? `<p class="meta">${escapeHtml(activity)}</p>` : ''}</header>
${listSection('Reviewer confirmations', confirmationTexts(report))}
${listSection('Version notes', report.warnings)}
${previous ? `<section><h2>Revision context</h2><p>Compared with report ${previous.number}, settings ${escapeHtml(previous.settings.version)}.</p>
  ${report.announcementChanged ? '<p>Announcement text changed.</p>' : ''}
  ${report.changedFields.length ? `<dl>${report.changedFields.map(field => `<div><dt>/${escapeHtml(field)}</dt>
    <dd>${escapeHtml(displayedSetting(previous.settings, field))} → ${escapeHtml(displayedSetting(report.settings, field))}</dd></div>`).join('')}</dl>` : ''}</section>` : ''}
<section><h2>Findings</h2>${report.findings.map(finding => {
    const earlier = previous && (finding.change || finding.previousClaimId) ? earlierFinding(report, previous, finding) : undefined
    return `<article><p class="state ${findingTone[finding.status]}">${escapeHtml(finding.status)}
      ${finding.change ? ' · ' + escapeHtml(finding.change) : ''}</p>
      <h3>${escapeHtml(finding.title)}</h3><p>${escapeHtml(finding.detail)}</p>${evidenceHtml(report, finding)}
      ${earlier && previous ? `<h4>Previous evidence</h4>${evidenceHtml(previous, earlier)}` : ''}</article>`
  }).join('')}</section>
${summary.earlier.length ? `<section><h2>Earlier conflicts without a verified match</h2>
  ${summary.earlier.map(({ source, finding }) => `<article><h3>${escapeHtml(finding.title)}</h3>
    <p>${escapeHtml(finding.detail)}</p>${evidenceHtml(source, finding)}</article>`).join('')}</section>` : ''}
${listSection('Coverage gaps', report.gaps)}
</main></body></html>
`.replace(/^[ \t]+$/gm, '')
}

export function reportFilename(report: Report) {
  const slug = (text: string) => text.replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'snapshot'
  return 'eventcheck-' + slug(report.settings.event_id) + '-' + slug(report.settings.version) + '-report-' + report.number + '.html'
}
