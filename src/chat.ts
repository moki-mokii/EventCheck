import type { Clarification, Finding, Report } from '../server/review.ts'
import { earlierFinding, getEarlierConflicts } from './qa-report.ts'

export type EvidenceLink = { reportId: string, findingId: string, label: string }
export type Reply = {
  text: string, links?: EvidenceLink[], choices?: { id: string, label: string }[],
  action?: { kind: 'preview', id: string, label: string } |
    { kind: 'clarify', id: Clarification, label: string } | { kind: 'revise', mode: 'edit' | 'upload', label: string },
}

export function evidenceLink(report: Pick<Report, 'id'>, finding: Finding, label?: string): EvidenceLink {
  return { reportId: report.id, findingId: finding.claim.id, label: label ?? finding.title }
}

export function replyTo(question: string, report: Report, previous: Report | undefined, scope: string): Reply {
  const q = question.toLowerCase()
  const findings = scope ? report.findings.filter(f => f.claim.id === scope) : report.findings
  const pick = (matches: Finding[], text: string): Reply => ({
    text, choices: matches.map(f => ({ id: f.claim.id, label: f.title + ' · line ' + f.claim.line })),
  })
  if (/\b(what (?:has )?changed|version difference|compare (?:the )?(?:versions|revisions)|v\d+ chang)/.test(q)) {
    const target = q.match(/\bv\d+\b/)?.[0]
    if (target && report.settings.version.toLowerCase() !== target)
      return { text: 'You are viewing ' + report.settings.version + '. Select a checked report for ' + target + ' to see its changes.' }
    if (!previous) return { text: report.settings.version + ' has no preceding report in this review.' }
    const changed = report.findings.filter(f => f.change === 'Resolved' || f.change === 'New Conflict')
    const unmatched = getEarlierConflicts(report, previous)
    return {
      text: (report.announcementChanged ? 'The announcement was rechecked with new text. ' : '') +
        (report.changedFields.length ? 'Changed fields: ' + report.changedFields.map(field => '/' + field).join(', ') + '. ' : 'Settings fields are unchanged. ') +
        (changed.length ? changed.map(f => f.change + ' — ' + f.title + '. ' + f.detail).join(' ') : 'No new or resolved conflicts.') +
        (unmatched.length ? ' Check the earlier conflicts without a verified match in this version.' : ''),
      links: [...changed.flatMap(f => {
        const old = earlierFinding(report, previous, f)
        return [...(old ? [evidenceLink(previous, old, previous.settings.version + ' · ' + old.title)] : []),
          evidenceLink(report, f, report.settings.version + ' · ' + f.title)]
      }), ...unmatched.map(({ source, finding }) => evidenceLink(source, finding, 'Earlier conflict · ' + finding.title))],
    }
  }
  if (/\b(attention|still open|open items|unresolved|any conflicts|what.*(?:fix|review)|remaining)\b/.test(q) && !/\b(would|price|cost)\b/.test(q)) {
    const pending = findings.filter(f => f.status !== 'Consistent')
    const unmatched = scope ? [] : getEarlierConflicts(report, previous)
    const notices = [
      ...pending.map(f => f.status + ' — ' + f.title + '. ' + f.detail),
      ...unmatched.map(({ source, finding }) => 'Earlier conflict in report ' + source.number + ' — ' + finding.title + '.'),
      ...(report.gaps.length ? ['Review the reported coverage gaps.'] : []),
      ...(!scope ? report.warnings : []),
    ]
    return {
      text: notices.join(' ') || 'No conflicts or pending confirmations in the selected checks.',
      links: [...pending.map(f => evidenceLink(report, f)),
        ...unmatched.map(({ source, finding }) => evidenceLink(source, finding, 'Earlier conflict · ' + finding.title))],
    }
  }
  if (/\b(hong kong time|hkt|utc|time ?zone|free sources|other free|only free)\b/.test(q) && !/\b(show|why|evidence)\b/.test(q)) {
    const kind = /time|hkt|utc/.test(q) ? 'announcementZone' : 'freeSources'
    if (!findings.some(f => f.clarification === kind)) return { text: 'This report has no open clarification of that type.' }
    return { text: 'Choose an answer and select Apply Answer and Recheck to update the report.',
      action: { kind: 'clarify', id: kind, label: 'Open clarification' } }
  }
  if (/\b(?:would|preview|what if|simulate|try)\b/.test(q) && /\b(?:tokens?|price|cost|fix)\b/.test(q)) {
    const price = q.match(/\b\d+\b/)?.[0]
    const available = findings.filter(f => f.previewPrice !== undefined && (!price || f.previewPrice === Number(price)))
    if (!available.length) return { text: 'There is no supported price preview for that request in this report.' }
    if (available.length > 1) return pick(available, 'Which reward promise would you like to preview?')
    const finding = available[0]
    return { text: 'You can preview a price of ' + finding.previewPrice + ' tokens. The preview uses the current report as its base.',
      links: [evidenceLink(report, finding)], action: { kind: 'preview', id: finding.claim.id, label: 'Preview Price at ' + finding.previewPrice } }
  }
  if (/\b(?:upload|replace|edit|change|set|lower|update|modify|revise)\b/.test(q) && /\b(?:settings|config|price|cost|tokens?|version|announcement)\b/.test(q)) {
    if (/\b(?:upload|replace)\b/.test(q)) return {
      text: 'Upload the revised announcement, the complete settings JSON, or both. A blank input uses the material from this report.',
      action: { kind: 'revise', mode: 'upload', label: 'Upload Revised Materials' },
    }
    return { text: 'Edit the announcement or settings from this report, then recheck your changes.',
      action: { kind: 'revise', mode: 'edit', label: 'Edit Current Materials' } }
  }
  if (/\b(why|evidence|calculation|how|came from|come from|explain|source|reason|shortfall)\b/.test(q) || q === 'explain this finding') {
    const target = /\b(short|shortfall|available|earn|come from|calculation)\b/.test(q) ? 'reachability' :
      /\b(price|cost)\b/.test(q) ? 'reward_cost' : /\b(level|eligib\w*)\b/.test(q) ? 'eligibility' : undefined
    const candidates = target ? findings.filter(f => f.claim.kind === target) : findings
    if (candidates.length > 1) return pick(candidates, 'Which finding should I explain?')
    if (candidates.length === 1) {
      const f = candidates[0]
      return { text: f.status + '. ' + f.detail + (f.math ? ' ' + f.math + '.' : ''),
        links: [evidenceLink(report, f, 'Announcement line ' + f.claim.line + ' · settings ' + report.settings.version)] }
    }
    return { text: 'This report lacks a checked finding for that question.' }
  }
  return { text: 'Ask about outstanding findings, request evidence, or ask what changed between checked settings revisions.' }
}
