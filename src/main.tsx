import { useEffect, useRef, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import type { Clarification, Finding, Preview, Report } from '../server/review.ts'
import type { Field, Settings } from '../server/settings.ts'
import { fields, templateVersion, workbenchApiVersion } from '../server/settings.ts'
import { evidenceLink, replyTo } from './chat.ts'
import type { EvidenceLink, Reply } from './chat.ts'
import { activityLabel, displayedSetting, earlierFinding, htmlReport, modeLabel, reportFilename, reviewSummary, textReport } from './qa-report.ts'
import './style.css'

type Bootstrap = {
  configured: boolean, reportChat?: boolean, fields: Record<Field, string>, templateVersion: string, apiVersion?: number,
  exampleSettings: Settings, exampleAnnouncement: string, reports: Report[], active?: string,
}
type Message = { question: string, answer: Reply, scope: string, fromDeepSeek?: boolean }
type View = 'draft' | 'report' | 'demo'
type RevisionDraft = { mode: 'edit' | 'upload', settings: string, announcement: string }
const statusClass = { Consistent: 'good', Conflict: 'bad', 'Needs Confirmation': 'pending' }
const draftSteps = ['Announcement', 'Settings', 'Review']
const deepSeekPending = 'Asking DeepSeek…'
const plural = (count: number, unit: string) => count + ' ' + unit + (count === 1 ? '' : 's')
function downloadFile(content: string, mime: string, name: string) {
  const url = URL.createObjectURL(new Blob([content], { type: mime }))
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

async function request<T>(path: string, input?: object): Promise<T> {
  const response = await fetch('/api/' + path, input ? {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input),
  } : undefined)
  const data = await response.json()
  if (!response.ok) throw new Error(data.error ?? 'The workbench request failed.')
  return data
}
const detail = (error: unknown) => error instanceof Error ? error.message : 'The workbench request failed.'

function FilePicker({ label, accept, disabled, onRead, onError }: {
  label: string, accept: string, disabled?: boolean, onRead: (text: string) => void, onError: (error: string) => void,
}) {
  const picker = useRef<HTMLInputElement>(null)
  async function read(file?: File) {
    if (!file || disabled) return
    if (file.size > 100_000) { onError('Choose a text file under 100 KB.'); return }
    try { onRead((await file.text()).replace(/^\uFEFF/, '')) } catch (error) { onError(detail(error)) }
  }
  return <div className="file-picker" onDragOver={event => event.preventDefault()} onDrop={event => { event.preventDefault(); void read(event.dataTransfer.files[0]) }}>
    <input type="file" ref={picker} accept={accept} hidden onChange={event => {
      void read(event.target.files?.[0]); event.target.value = ''
    }} />
    <button className="quiet" type="button" disabled={disabled} onClick={() => picker.current?.click()}>↑ {label}</button>
  </div>
}

function Dialog({ title, children, close }: { title: string, children: ReactNode, close: () => void }) {
  const modal = useRef<HTMLDialogElement>(null)
  useEffect(() => { modal.current?.showModal() }, [])
  return <dialog ref={modal} onCancel={event => { event.preventDefault(); close() }} aria-label={title}>
    <div className="dialog-head"><h2>{title}</h2><button className="quiet close" onClick={close} aria-label="Close dialog">×</button></div>
    {children}
  </dialog>
}

function ReviewMaterials({ announcement, settings }: { announcement: string, settings: Settings }) {
  return <div className="input-grid review-materials">
    <section>
      <h3>Announcement</h3>
      <pre className="announcement-text" role="region" aria-label="Announcement text" tabIndex={0}>{announcement}</pre>
    </section>
    <section>
      <h3>Event settings</h3>
      <pre role="region" aria-label="Event settings JSON" tabIndex={0}>{JSON.stringify(settings, null, 2)}</pre>
    </section>
  </div>
}

function App() {
  const [data, setData] = useState<Bootstrap>()
  const [reports, setReports] = useState<Report[]>([])
  const [demos, setDemos] = useState<Report[]>([])
  const [active, setActive] = useState('')
  const [selected, setSelected] = useState('')
  const [view, setView] = useState<View>('draft')
  const [announcement, setAnnouncement] = useState('')
  const [settings, setSettings] = useState('')
  const [settingsCheck, setSettingsCheck] = useState<{ draft: string, settings?: Settings, error?: string }>()
  const [busy, setBusy] = useState('')
  const [failure, setFailure] = useState('')
  const [notice, setNotice] = useState('')
  const [revision, setRevision] = useState<RevisionDraft>()
  const [evidence, setEvidence] = useState<EvidenceLink>()
  const [whatIf, setWhatIf] = useState<Preview>()
  const [clarifying, setClarifying] = useState<Clarification>()
  const [choice, setChoice] = useState('')
  const [snoozed, setSnoozed] = useState<Record<string, Clarification[]>>({})
  const [messages, setMessages] = useState<Record<string, Message[]>>({})
  const [question, setQuestion] = useState('')
  const [scope, setScope] = useState('')
  const announcementField = useRef<HTMLTextAreaElement>(null)
  const localReviewButton = useRef<HTMLButtonElement>(null)
  const chatField = useRef<HTMLInputElement>(null)
  const chatEnd = useRef<HTMLDivElement>(null)
  const report = (view === 'demo' ? demos : reports).find(item => item.id === selected)
  const previous = (view === 'demo' ? demos : reports).find(item => item.id === report?.previousId)
  const summary = report ? reviewSummary(report, previous) : undefined
  const current = reports.find(item => item.id === active)
  const compatibleServer = data?.templateVersion === templateVersion && data.apiVersion === workbenchApiVersion
  const hasAnnouncement = !!announcement.trim()
  const hasSettings = !!settings.trim()
  const validation = compatibleServer && settingsCheck?.draft === settings ? settingsCheck : undefined
  const canReview = compatibleServer && hasAnnouncement && !!validation?.settings && !busy
  const canRunLive = compatibleServer && data.configured && !busy
  const currentStep = !hasAnnouncement ? 0 : validation?.settings ? 2 : 1
  const readOnly = report?.mode === 'demo' || report?.id !== active || !compatibleServer
  const canAskDeepSeek = !readOnly && compatibleServer && data.configured && data.reportChat
  const evidenceReport = [...reports, ...demos].find(item => item.id === evidence?.reportId)
  const retainedEvidence = summary?.earlier.find(item => item.source.id === evidence?.reportId &&
    item.finding.claim.id === evidence?.findingId)
  const selectedEvidence = evidenceReport ?? retainedEvidence?.source
  const evidenceFinding = evidenceReport?.findings.find(item => item.claim.id === evidence?.findingId) ?? retainedEvidence?.finding
  const chat = report ? messages[report.id] ?? [] : []
  const currentSettingsJson = report ? JSON.stringify(report.settings, null, 2) : ''
  const editedSettings = revision?.settings.trim()
  const editedAnnouncement = revision?.announcement.replace(/\r\n/g, '\n')
  const revisedSettings = editedSettings && (revision?.mode === 'upload' || editedSettings !== currentSettingsJson)
    ? editedSettings : undefined
  const revisedAnnouncement = editedAnnouncement?.trim() && editedAnnouncement !== report?.announcement
    ? editedAnnouncement : undefined
  const canRecheck = !!(revisedSettings || revisedAnnouncement) &&
    (revision?.mode === 'upload' || !!(editedSettings && editedAnnouncement?.trim()))

  useEffect(() => {
    request<Bootstrap>('bootstrap').then(snapshot => {
      setData(snapshot); setReports(snapshot.reports); setActive(snapshot.active ?? '')
    }).catch(error => setFailure(detail(error)))
  }, [])
  useEffect(() => {
    if (!compatibleServer || !hasSettings) return
    let stale = false
    const timer = setTimeout(() => request<Settings>('validate', { settings }).then(checked => {
      if (!stale) setSettingsCheck({ draft: settings, settings: checked })
    }).catch(error => { if (!stale) setSettingsCheck({ draft: settings, error: detail(error) }) }), 180)
    return () => { stale = true; clearTimeout(timer) }
  }, [settings, hasSettings, compatibleServer])
  useEffect(() => { if (chat.length) chatEnd.current?.scrollIntoView({ block: 'nearest' }) }, [chat.length, selected])

  function show(next: View, id = '') {
    setView(next); setSelected(id); setFailure(''); setNotice(''); setEvidence(undefined)
    setWhatIf(undefined); setRevision(undefined); setClarifying(undefined); setScope(''); setQuestion('')
  }
  function accept(next: Report) {
    setReports(existing => [...existing, next].slice(-40))
    setActive(next.id)
    show('report', next.id)
  }
  async function run(mode: 'your' | 'local' = 'your') {
    if (!canReview || (mode === 'your' && !canRunLive)) return
    setFailure(''); setNotice(''); setBusy('Checking announcement and settings…')
    try { accept(await request<Report>('review', { mode, announcement, settings })) }
    catch (error) { setFailure(detail(error)) } finally { setBusy('') }
  }
  async function openDemo() {
    setFailure(''); setBusy('Opening demo…')
    try {
      const result = demos.length ? demos : (await import('../server/recorded-demo.json')).default as Report[]
      setDemos(result); show('demo', result[0].id)
    } catch (error) { setFailure(detail(error)) } finally { setBusy('') }
  }
  async function recheck(event: FormEvent) {
    event.preventDefault()
    if (busy || readOnly || !report || !canRecheck) return
    let label = revisedAnnouncement ? 'Revised materials' : 'Revised settings'
    setFailure(''); setWhatIf(undefined); setBusy(label + ' not checked · showing ' + report.settings.version)
    try {
      let settingsForRecheck = revisedSettings
      if (settingsForRecheck) {
        const validated = await request<Settings>('validate', { settings: settingsForRecheck })
        if ((Object.keys(fields) as Field[]).every(field => validated[field] === report.settings[field])) settingsForRecheck = undefined
        label = validated.version
      }
      if (!settingsForRecheck && !revisedAnnouncement) throw new Error('Change at least one setting before rechecking.')
      setBusy(label + ' not checked · showing ' + report.settings.version)
      accept(await request<Report>('revise', { reportId: report.id, settings: settingsForRecheck, announcement: revisedAnnouncement }))
    } catch (error) { setFailure(label + ' check failed · showing ' + report.settings.version + '. ' + detail(error)) }
    finally { setBusy('') }
  }
  async function answer(event: FormEvent) {
    event.preventDefault()
    if (readOnly || !report || !clarifying || !choice) return
    setFailure(''); setBusy('Applying clarification…')
    try { accept(await request<Report>('clarify', { reportId: report.id, kind: clarifying,
      value: clarifying === 'freeSources' ? choice === 'yes' : choice })) }
    catch (error) { setFailure(detail(error)) } finally { setBusy('') }
  }
  async function openPreview(id: string) {
    if (readOnly || !report) return
    setFailure('')
    try { setWhatIf(await request<Preview>('preview', { reportId: report.id, findingId: id })) }
    catch (error) { setFailure(detail(error)) }
  }
  function ask(text: string, target = scope) {
    if (!report || readOnly || busy || !text.trim()) return
    const question = text.trim().slice(0, 500)
    addChatMessage(report.id, { question, answer: replyTo(question, report, previous, target), scope: target })
  }
  function addChatMessage(reportId: string, message: Message) {
    setMessages(existing => ({ ...existing, [reportId]: [...(existing[reportId] ?? []), message].slice(-60) }))
    setQuestion('')
  }
  async function askDeepSeek() {
    const text = question.trim()
    if (!report || !canAskDeepSeek || busy || !text) return
    const priorQuestion = chat.findLast(message => message.fromDeepSeek && message.scope === scope)?.question
    setBusy(deepSeekPending)
    try {
      const answer = await request<Reply>('report-chat', { reportId: report.id, question: text, scope, priorQuestion })
      addChatMessage(report.id, { question: text, answer, scope, fromDeepSeek: true })
    } catch {
      const local = replyTo(text, report, previous, scope)
      addChatMessage(report.id, { question: text, scope, answer: {
        ...local, text: 'DeepSeek could not answer. Local reply: ' + local.text,
      } })
    } finally { setBusy('') }
  }
  function openClarification(kind: Clarification) { setChoice(''); setClarifying(kind); setFailure('') }
  function openRevision(mode: RevisionDraft['mode']) {
    if (!report || readOnly) return
    setWhatIf(undefined); setFailure('')
    setRevision(mode === 'edit' ? { mode, settings: currentSettingsJson, announcement: report.announcement } :
      { mode, settings: '', announcement: '' })
  }
  function editRevision(field: 'settings' | 'announcement', value: string) {
    setRevision(current => current ? { ...current, [field]: value } : current)
  }
  async function copySummary() {
    if (!report) return
    try { await navigator.clipboard.writeText(textReport(report, previous)); setNotice('QA summary copied.') }
    catch (error) { setFailure(detail(error)) }
  }
  function downloadReport() {
    if (!report) return
    downloadFile(htmlReport(report, previous), 'text/html;charset=utf-8', reportFilename(report))
  }

  function downloadExample() {
    if (!data) return
    downloadFile(JSON.stringify(data.exampleSettings, null, 2) + '\n', 'application/json', 'eventcheck-settings-v1.json')
  }
  function editAnnouncement(text: string) {
    setAnnouncement(text)
    setNotice('')
  }
  function editSettings(text: string) {
    setSettings(text)
    setNotice('')
  }
  function loadEditableSample() {
    if (!compatibleServer || busy || hasAnnouncement || hasSettings) return
    setAnnouncement(data.exampleAnnouncement)
    setSettings(JSON.stringify(data.exampleSettings, null, 2))
    setFailure('')
    setNotice('Sample materials loaded. You can edit both inputs before running a review.')
    announcementField.current?.focus()
  }
  function focusReviewActions() {
    localReviewButton.current?.scrollIntoView({ block: 'center' })
    localReviewButton.current?.focus({ preventScroll: true })
  }
  const missing = validation?.settings && data ? (Object.keys(data.fields) as Field[])
    .filter(field => field !== 'redeem_start' && validation.settings?.[field] === undefined) : []

  return <>
    <header className="topbar">
      <div className="wrap top-inner">
        <button className="brand" onClick={() => show('draft')} disabled={!!busy}><span className="brand-mark" aria-hidden="true">✓</span>EventCheck</button>
        <nav aria-label="Workbench">
          <button className={view === 'draft' ? 'nav-active' : ''} disabled={!!busy} onClick={() => show('draft')}>New review</button>
          <button className={view === 'report' ? 'nav-active' : ''} disabled={!current || !!busy} onClick={() => show('report', active)}>Reports</button>
        </nav>
      </div>
    </header>

    <main className="wrap">
      {data && !compatibleServer && <div className="banner warning" role="alert">
        This page and the running EventCheck server are from different versions. Save any reports you want to keep,
        restart EventCheck in the updated project folder, then reload this page.
      </div>}
      {busy && busy !== deepSeekPending && <div className="banner working" role="status"><span className="spinner" />{busy}</div>}
      {failure && revision === undefined && clarifying === undefined && <div className="banner error" role="alert">{failure}</div>}
      {view !== 'draft' && notice && <div className="banner working" role="status">{notice}</div>}
      {view === 'draft' ? <>
        <section className="page-heading">
          <div><h1>Review your event</h1><p>Check what your announcement promises against the settings you plan to release.</p></div>
          <div className="actions draft-actions">
            {!hasAnnouncement && !hasSettings && <button className="secondary" disabled={!!busy || !compatibleServer} onClick={loadEditableSample}>Load editable sample</button>}
            <button className="secondary" disabled={!!busy || !data} onClick={() => void openDemo()}>▷ Open recorded demo</button>
          </div>
        </section>
        {compatibleServer && !data.configured && <div className="banner warning">Live review needs a DeepSeek API key. You can run a local review with your files.</div>}
        <ol className="workflow-steps" aria-label="Review workflow">
          {draftSteps.map((step, index) => {
            const label = <><span className="step-marker" aria-hidden="true">{index < currentStep ? '✓' : index + 1}</span>{step}</>
            return <li key={step} aria-current={currentStep === index ? 'step' : undefined}>
              {step === 'Review' && canReview ? <button type="button" className="workflow-step workflow-jump" aria-label="Review actions"
                onClick={focusReviewActions}>{label}<span className="workflow-arrow" aria-hidden="true">↓</span></button> : <span className="workflow-step">{label}</span>}
            </li>
          })}
        </ol>
        <form onSubmit={event => { event.preventDefault(); void run() }}>
          <div className="input-grid">
            <section className="panel input-panel">
              <div className="panel-heading"><div><h2>Announcement</h2><p>Paste the English text players will see.</p></div>
                <FilePicker label="Upload TXT" accept=".txt,text/plain" disabled={!!busy} onRead={editAnnouncement} onError={setFailure} /></div>
              <textarea ref={announcementField} aria-label="Announcement" className="announcement-input" value={announcement} maxLength={20_000} disabled={!!busy}
                onChange={event => editAnnouncement(event.target.value)} placeholder="Paste announcement text here…" />
              <div className="panel-foot"><span>{announcement ? announcement.split(/\r?\n/).length + ' lines' : 'Plain text'}</span>
                <span>{announcement.length.toLocaleString()} / 20,000</span></div>
            </section>
            <section className="panel input-panel">
              <div className="panel-heading"><div><h2>Event settings</h2><p>Paste JSON or drop a file on Upload JSON.</p></div>
                <FilePicker label="Upload JSON" accept=".json,application/json" disabled={!!busy} onRead={editSettings} onError={setFailure} /></div>
              <textarea aria-label="Event settings JSON" className="code-input" value={settings} maxLength={25_000} disabled={!!busy}
                onChange={event => editSettings(event.target.value)} placeholder={'{\n  "event_id": "starfarer",\n  "version": "v1"\n}'} />
              <div className="panel-foot"><span>{validation?.settings ? validation.settings.event_id + ' · ' + validation.settings.version :
                compatibleServer && hasSettings && !validation ? 'Validating settings…' : 'Event settings template'}</span>
                <button className="quiet" type="button" disabled={!data} onClick={downloadExample}>↓ Download Example JSON</button></div>
              {validation?.error && <p className="field-error" role="alert">{validation.error}</p>}
              {!!missing.length && <p className="field-warning">Checks that require missing fields may need confirmation. {missing.map(field => '/' + field).join(', ')}</p>}
            </section>
          </div>
          <div className="run-bar">
            <div>
              {notice && <p className="draft-notice" role="status">{notice}</p>}
              <p>Live review sends the announcement to DeepSeek. Local review checks supported wording entirely on this computer.</p>
            </div>
            <div className="actions">
              <button ref={localReviewButton} type="button" className="secondary" disabled={!canReview} onClick={() => void run('local')}>Run Local Review</button>
              <button type="submit" className="primary" disabled={!canRunLive || !canReview}>Run Review <span aria-hidden="true">→</span></button>
            </div>
          </div>
        </form>
        {data && <details className="template"><summary>Settings field reference</summary>
          <dl>{(Object.entries(data.fields) as [Field, string][]).map(([field, description]) => <div key={field}><dt>/{field}</dt><dd>{description}</dd></div>)}</dl>
        </details>}
      </> : report && summary && <>
        <section className="page-heading">
          <div><div className="eyebrow">{modeLabel[report.mode]} <span>·</span> {report.mode === 'demo' ? 'Offline replay' : 'Check complete'}</div>
            <h1>{report.settings.reward_name ?? report.settings.event_id}</h1>
            <p>Settings {report.settings.version} · Report {report.number}{readOnly ? ' · Read only' : ''}</p></div>
          <div className="actions">
            <button className="secondary" onClick={downloadReport} disabled={!!busy}>Download QA Report</button>
            {!readOnly && <><button className="secondary" onClick={() => void copySummary()} disabled={!!busy}>Copy QA Summary</button>
              <button className="secondary" onClick={() => openRevision('edit')} disabled={!!busy}>Edit Current Materials</button>
              <button className="primary" onClick={() => openRevision('upload')} disabled={!!busy}>↑ Upload Revised Materials</button></>}
            {view === 'demo' && <button className="secondary" disabled={!!busy} onClick={() => show('draft')}>← Back to draft</button>}
          </div>
        </section>
        {report.warnings.map(warning => <div key={warning} className="banner warning">{warning}</div>)}
        {report.mode === 'local' && <div className="banner working">Local rules checked supported wording. Review coverage gaps and any extra prerequisites.</div>}
        <div className={'banner ' + summary.tone} aria-label="Review status">
          <strong>{summary.label}</strong>{summary.earlier.length ? ' · ' + plural(summary.earlier.length, 'earlier conflict') : ''}
        </div>
        <div className="report-toolbar">
          <div className="stats">{(['Conflict', 'Needs Confirmation', 'Consistent'] as const).map(status => {
            const count = report.findings.filter(f => f.status === status).length
            return <span key={status} className={'pill ' + statusClass[status]}>{status === 'Conflict' ? plural(count, 'conflict') :
              count + (status === 'Consistent' ? ' consistent' : ' awaiting confirmation')}</span>
          })}</div>
          <label className="select-label">History<select value={report.id} disabled={!!busy} onChange={event => show(view, event.target.value)}>
            {(view === 'demo' ? demos : reports).slice().reverse().map(item => <option key={item.id} value={item.id}>
              {item.settings.version} · Report {item.number} · {item.settings.event_id}
            </option>)}
          </select></label>
        </div>
        <details key={report.id} className="template report-materials">
          <summary>Materials used in this review</summary>
          <ReviewMaterials announcement={report.announcement} settings={report.settings} />
        </details>
        <div className="report-grid">
          <section aria-label="Review findings">
            {previous && <div className="change-panel"><strong>{report.findings.filter(f => f.change === 'Resolved').length} resolved · {plural(report.findings.filter(f => f.change === 'New Conflict').length, 'new conflict')}</strong>
              {report.announcementChanged && <small>Announcement revised</small>}
              <small>{plural(report.rechecked, 'check')} rerun · based on {previous.settings.version} · Report {previous.number}</small></div>}
            {!!summary.earlier.length && <details className="template coverage" open>
              <summary>Earlier conflicts without a verified match <span>{summary.earlier.length}</span></summary>
              {summary.earlier.map(({ source, finding }) => <button key={source.id + finding.claim.id} className="evidence-row"
                onClick={() => setEvidence(evidenceLink(source, finding))}>
                <strong>{finding.title}</strong><span>Report {source.number} · Line {finding.claim.line} →</span>
              </button>)}
            </details>}
            {report.findings.filter(f => f.status !== 'Consistent' || f.change === 'Resolved').map(f => {
              const earlier = earlierFinding(report, previous, f)
              return <article className={'panel finding ' + statusClass[f.status]} key={f.claim.id}>
              <div className="finding-status"><span className={'pill ' + statusClass[f.status]}>{f.status}</span>{f.change && <span className="tag">{f.change}</span>}</div>
              <h2>{f.title}</h2>
              {f.available !== undefined && <div className="numbers">{f.available} available <span>/</span> {f.required} required</div>}
              <p>{f.detail}</p>
              <div className="finding-actions">
                <button className="quiet" onClick={() => setEvidence(evidenceLink(report, f))}>View evidence · Line {f.claim.line}</button>
                {!readOnly && <button className="quiet" disabled={!!busy} onClick={() => { setScope(f.claim.id); ask('Explain this finding', f.claim.id); chatField.current?.focus() }}>Ask about this finding</button>}
                {previous && f.change && earlier && <button className="quiet" onClick={() => setEvidence(evidenceLink(previous, earlier))}>
                  Evidence in {previous.settings.version} · Report {previous.number}</button>}
              </div>
              {!readOnly && f.previewPrice !== undefined && <button className="secondary next-step" disabled={!!busy} onClick={() => void openPreview(f.claim.id)}>Preview Price at {f.previewPrice}</button>}
              {!readOnly && f.clarification && <button className="secondary next-step" disabled={!!busy} onClick={() => openClarification(f.clarification!)}>
                {snoozed[report.id]?.includes(f.clarification) ? 'Reopen clarification' : 'Answer clarification'}
              </button>}
              {f.related && report.findings.find(item => item.claim.id === f.related) && <button className="secondary next-step"
                onClick={() => setEvidence(evidenceLink(report, report.findings.find(item => item.claim.id === f.related)!))}>View linked finding</button>}
              {!readOnly && f.status !== 'Consistent' && !f.clarification && !f.related && !f.condition && f.previewPrice === undefined &&
                <button className="secondary next-step" disabled={!!busy} onClick={() => openRevision('edit')}>Edit Current Materials</button>}
            </article>})}
            {!!report.findings.filter(f => f.status === 'Consistent' && f.change !== 'Resolved').length && <details className="template consistent">
              <summary>Consistent findings</summary>{report.findings.filter(f => f.status === 'Consistent' && f.change !== 'Resolved').map(f =>
                <button key={f.claim.id} className="evidence-row" onClick={() => setEvidence(evidenceLink(report, f))}><strong>{f.title}</strong><span>Line {f.claim.line} →</span></button>)}
            </details>}
            {!!report.gaps.length && <details className="template coverage" open><summary>Coverage gaps <span>{report.gaps.length}</span></summary>
              <ul>{report.gaps.map(gap => <li key={gap}>{gap}</li>)}</ul></details>}
            {report.activity && <details className="template">
              <summary>{report.mode === 'demo' ? 'Recorded activity' : 'Review activity'} <span>{plural(report.activity.modelRequests, 'model request')}</span></summary>
              <dl>
                <div><dt>Operation</dt><dd>{activityLabel[report.activity.action]}</dd></div>
                {report.activity.model && <div><dt>Model</dt><dd>{report.activity.model}</dd></div>}
                <div><dt>Checks run</dt><dd>{report.rechecked} of {report.findings.length}</dd></div>
                <div><dt>Server time</dt><dd>{(report.activity.elapsedMs / 1000).toFixed(2)} s</dd></div>
              </dl>
            </details>}
          </section>
          <aside className="panel chat">
          <div className="chat-heading"><h2>Ask EventCheck</h2><p>{report.settings.event_id} · {report.settings.version} · Report {report.number}</p></div>
            {!readOnly && <label className="select-label scope">Scope<select value={scope} disabled={!!busy} onChange={event => setScope(event.target.value)}>
              <option value="">Entire report</option>{report.findings.map(f => <option key={f.claim.id} value={f.claim.id}>{f.title} · Line {f.claim.line}</option>)}
            </select></label>}
            <div className="chat-messages" aria-live="polite">
              {!!chat.length && chat.map(({ question, answer, fromDeepSeek }, index) => <div key={index} className="chat-turn">
                <p className="bubble question">{question}</p>
                <div className="bubble response">
                  {fromDeepSeek && <span className="chat-model">DeepSeek</span>}
                  <p className="chat-answer">{answer.text}</p>
                  {answer.links?.map(link => <button key={link.reportId + link.findingId} className="text-link" onClick={() => setEvidence(link)}>{link.label} ↗</button>)}
                  {!readOnly && answer.choices?.map(item => <button key={item.id} className="text-link" disabled={!!busy} onClick={() => { setScope(item.id); ask(question, item.id) }}>{item.label} →</button>)}
                  {!readOnly && answer.action && <button className="secondary" disabled={!!busy} onClick={() => {
                    const action = answer.action
                    if (action?.kind === 'preview') void openPreview(action.id)
                    if (action?.kind === 'clarify') openClarification(action.id)
                    if (action?.kind === 'revise') openRevision(action.mode)
                  }}>{answer.action.label}</button>}
                </div>
              </div>)}
              {!chat.length && <p className="chat-empty">{readOnly ? 'No chat messages for this snapshot. Evidence is available in the findings.' : 'Ask about a finding or compare checked versions.'}</p>}
              <div ref={chatEnd} />
            </div>
            {!readOnly && <div className="chat-compose">
              <div className="quick-actions">{['What still needs attention?', report.findings.some(f => f.available !== undefined) ? 'Where did the token total come from?' : 'Show me the evidence.',
                ...(previous ? ['What changed?'] : [])].map(text => <button key={text} className="quick-button" disabled={!!busy} onClick={() => ask(text)}>{text}</button>)}</div>
              {busy === deepSeekPending && <p className="chat-status" role="status"><span className="spinner" />{busy}</p>}
              <form className={canAskDeepSeek ? 'chat-form-with-model' : undefined} onSubmit={event => { event.preventDefault(); ask(question) }}>
                <input ref={chatField} aria-label="Ask about the report" placeholder="Ask about this report…" value={question} maxLength={500} disabled={!!busy}
                  onChange={event => setQuestion(event.target.value)} />
                {canAskDeepSeek ? <div className="actions">
                  <button className="secondary" disabled={!question.trim() || !!busy}>Ask locally</button>
                  <button type="button" className="primary" disabled={!question.trim() || !!busy} onClick={() => void askDeepSeek()}>Ask DeepSeek</button>
                </div> : <button className="primary" disabled={!question.trim() || !!busy} aria-label="Send question">↑</button>}
              </form>
              {canAskDeepSeek && <p className="chat-status">Ask DeepSeek sends the question and checked report evidence to DeepSeek.</p>}
            </div>}
          </aside>
        </div>
      </>}
    </main>
    {evidence && selectedEvidence && evidenceFinding && <Dialog title="Finding evidence" close={() => setEvidence(undefined)}>
      <div className="dialog-body">
        <p className="eyebrow">{modeLabel[selectedEvidence.mode]} · Settings {selectedEvidence.settings.version} · Report {selectedEvidence.number}</p>
        <h3>{evidenceFinding.title}</h3><p>{evidenceFinding.detail}</p>
        <h4>Announcement · Line {evidenceFinding.claim.line}</h4><blockquote>{evidenceFinding.claim.quote}</blockquote>
        {evidenceFinding.condition && <><h4>Unverified condition · Line {evidenceFinding.condition.line}</h4>
          <blockquote>{evidenceFinding.condition.quote}</blockquote></>}
        {!!evidenceFinding.math && <><h4>Calculation</h4><code>{evidenceFinding.math}</code></>}
        <h4>Settings · {selectedEvidence.template}</h4>
        <dl className="field-list">{evidenceFinding.fields.map(field => <div key={field}><dt>/{field}</dt><dd>{displayedSetting(selectedEvidence.settings, field)}</dd></div>)}</dl>
        {((evidenceFinding.fields.includes('timezone') && evidenceFinding.claim.kind !== 'reachability' && selectedEvidence.answers.announcementZone) ||
          (evidenceFinding.fields.includes('free_sources_complete') && selectedEvidence.answers.freeSources)) && <><h4>Reviewer confirmation</h4>
          <ul>{Object.entries(selectedEvidence.answers).filter(([kind]) =>
            kind === 'announcementZone' ? !!evidenceFinding.claim.date : evidenceFinding.claim.kind === 'reachability').map(([kind, value]) =>
            <li key={kind}>{kind === 'announcementZone' ? 'Announcement time zone' : 'Free sources complete'}: {String(value.value)} · {new Date(value.recordedAt).toLocaleString()}</li>)}</ul></>}
      </div>
    </Dialog>}
    {whatIf && report?.id === whatIf.baseId && <Dialog title="Price preview" close={() => setWhatIf(undefined)}>
      <div className="dialog-body">
        <p className="eyebrow">Preview Only · based on {report.settings.version} · Report {report.number}</p>
        <h3>{whatIf.currentPrice} actual → {whatIf.price} hypothetical</h3>
        {whatIf.effects.map(({ before, after }) => <div key={before.claim.id} className="preview-effect">
          <strong>{after.title}</strong><span>{before.status} → {after.status}</span><p>{after.detail}</p>
          <button className="quiet" onClick={() => { setWhatIf(undefined); setEvidence(evidenceLink(report, before)) }}>View base evidence</button>
        </div>)}
        <div className="actions">
          <button className="secondary" onClick={() => openRevision('edit')}>Edit Current Materials</button>
          <button className="primary" onClick={() => openRevision('upload')}>Upload Revised Materials</button>
        </div>
      </div>
    </Dialog>}
    {revision && report && <Dialog title={revision.mode === 'edit' ? 'Edit current materials' : 'Upload revised materials'}
      close={() => { if (!busy) setRevision(undefined) }}>
      <form className="dialog-body" onSubmit={recheck}>
        {revision.mode === 'edit' ? <p>Start with the announcement and settings from report {report.number}. Edit either or both.</p>
          : <p>Upload or paste the revised announcement, the complete settings JSON, or both. A blank input uses the material from report {report.number}.</p>}
        <div className="revision-field-head">
          <label htmlFor="revision-announcement">Announcement</label>
          <FilePicker label={revision.mode === 'edit' ? 'Replace TXT' : 'Upload TXT'} accept=".txt,text/plain" disabled={!!busy}
            onRead={text => editRevision('announcement', text)} onError={setFailure} />
        </div>
        <textarea id="revision-announcement" placeholder="Paste revised announcement…" maxLength={20_000} value={revision.announcement}
          disabled={!!busy} onChange={event => editRevision('announcement', event.target.value)} />
        <div className="revision-field-head">
          <label htmlFor="revision-settings">Settings JSON</label>
          <FilePicker label={revision.mode === 'edit' ? 'Replace JSON' : 'Upload JSON'} accept=".json,application/json" disabled={!!busy}
            onRead={text => editRevision('settings', text)} onError={setFailure} />
        </div>
        <textarea id="revision-settings" className="code-input" placeholder="Paste revised JSON…" value={revision.settings}
          disabled={!!busy} onChange={event => editRevision('settings', event.target.value)} />
        {revisedAnnouncement && <p>{report.mode === 'local'
          ? 'The revised announcement will be checked locally.'
          : 'Rechecking changed announcement text sends it to DeepSeek.'}</p>}
        {failure && <p className="field-error" role="alert">{failure}</p>}{busy && <p role="status">{busy}</p>}
        <div className="actions"><button type="button" className="secondary" disabled={!!busy} onClick={() => setRevision(undefined)}>Cancel</button>
          <button className="primary" disabled={!canRecheck || !!busy}>
            {revision.mode === 'edit' ? 'Recheck changes' : 'Recheck materials'}</button></div>
      </form>
    </Dialog>}
    {clarifying && report && <Dialog title={clarifying === 'announcementZone' ? 'Announcement time zone' : 'Free token sources'} close={() => { if (!busy) setClarifying(undefined) }}>
      <form className="dialog-body" onSubmit={answer}>
        <p>{clarifying === 'announcementZone' ? 'Which time zone does the announcement use? This determines the instant compared with settings.' :
          'Do the settings list every applicable free source? This determines whether the known shortfall is conclusive.'}</p>
        <label className="select-label">Your answer<select value={choice} onChange={event => setChoice(event.target.value)}>
          <option value="">Choose an answer</option>
          {clarifying === 'announcementZone' ? <><option value="Asia/Hong_Kong">Hong Kong time</option><option value="UTC">UTC</option>
            {report.settings.timezone && !['Asia/Hong_Kong', 'UTC'].includes(report.settings.timezone) && <option>{report.settings.timezone}</option>}</> :
            <><option value="yes">Yes, all sources are listed</option><option value="no">No, other sources are available</option></>}
        </select></label>
        {failure && <p className="field-error" role="alert">{failure}</p>}
        <div className="actions"><button type="button" className="secondary" disabled={!!busy} onClick={() => {
          setSnoozed(existing => ({ ...existing, [report.id]: [...(existing[report.id] ?? []), clarifying] })); setClarifying(undefined); setFailure('')
        }}>Defer</button><button className="primary" disabled={!choice || !!busy}>Apply Answer and Recheck</button></div>
      </form>
    </Dialog>}
  </>
}

createRoot(document.getElementById('root')!).render(<App />)
