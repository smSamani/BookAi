import { useEffect, useState } from 'react';
import { Activity, CheckCircle2, CircleAlert, Pause, Play, RefreshCw, Workflow } from 'lucide-react';
import type { AiOperationsOverview, AiOperationalCount, AiRouteLabScenario, AiRouteLabResult, AiHumanMessageView } from '../../../shared/contracts/aiOperations.js';
import type { EscalationQueueResponse } from '../../../shared/contracts/index.js';
import { api } from '../../api/client';
import { useStaffAuth } from '../../context/StaffAuthContext';

const panel = 'rounded-xl border border-outline-variant bg-surface p-5 shadow-sm';
const short = (id: string) => id.slice(0, 8);
const human = (value: string) => value.replaceAll('_', ' ');
const time = (value: string) => new Date(value).toLocaleString();

function CountCard({ label, items }: { label: string; items: AiOperationalCount[] }) {
  return <section className={panel}>
    <div className="text-xs uppercase tracking-widest text-on-surface-variant">{label}</div>
    <div className="text-3xl font-bold mt-2">{items.reduce((total, item) => total + item.count, 0)}</div>
    <div className="mt-3 space-y-1 text-sm">{items.length ? items.map(item =>
      <div key={item.state} className="flex justify-between gap-3"><span className="capitalize">{human(item.state)}</span><span className="font-mono">{item.count}</span></div>
    ) : <span className="text-on-surface-variant">No records</span>}</div>
  </section>;
}

export function AiOperationsPanel() {
  const { hasPermission } = useStaffAuth();
  const canOperate = hasPermission('ai_operations.operate');
  const canHumanRead=canOperate&&hasPermission('repair_chat.staff.read');
  const canHumanReply=canHumanRead&&hasPermission('repair_chat.staff.reply');
  const canReviewBooking = canOperate && hasPermission('booking.staff.read');
  const [humanConversation,setHumanConversation]=useState<string|null>(null);
  const [humanMessages,setHumanMessages]=useState<AiHumanMessageView|null>(null);
  const [humanReply,setHumanReply]=useState('');
  const [overview, setOverview] = useState<AiOperationsOverview | null>(null);
  const [escalations, setEscalations] = useState<EscalationQueueResponse | null>(null);
  const [selectedRun, setSelectedRun] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [scenario, setScenario] = useState<AiRouteLabScenario>('missing_consent');
  const [labResult, setLabResult] = useState<AiRouteLabResult | null>(null);
  const [labBusy, setLabBusy] = useState(false);
  async function runLab() {
    setLabBusy(true); setLabResult(null); setError(null);
    try { setLabResult(await api.runAiRouteLab(scenario)); }
    catch { setError('Unable to run the isolated synthetic scenario.'); }
    finally { setLabBusy(false); }
  }

  async function refresh() {
    setLoading(true); setError(null); setHumanMessages(null); setHumanConversation(null); setHumanReply('');
    try {
      const [next, queue] = await Promise.all([api.aiOperations(), api.aiEscalations()]);
      setOverview(next); setEscalations(queue);
    } catch {
      setError('Unable to load AI operations. Check the staff session or backend availability.');
      setOverview(null); setEscalations(null);
    } finally { setLoading(false); }
  }
  useEffect(() => { void refresh(); }, []);
  async function change(conversation: AiOperationsOverview['conversations'][number]) {
    if (!canOperate || busy || !overview?.fixtureEnabled || !['active', 'paused_for_human'].includes(conversation.status)) return;
    const action = conversation.status === 'active' ? 'pause' : 'release';
    if(action==='release' && conversation.requiresBookingReview){setError('Resolve each reserved booking in Core before release.');return;}
    if (!window.confirm(action === 'pause'
      ? 'Pause automated replies and invalidate queued automation for this conversation?'
      : 'Release human takeover? Only new eligible customer messages can start automation. This does not grant consent.')) return;
    setBusy(conversation.conversationId); setFeedback(null); setError(null);
    try {
      await api.changeAiAutomation(conversation.conversationId, {
        operationId: crypto.randomUUID(), action, expectedStatus: action === 'pause' ? 'active' : 'paused_for_human', expectedGeneration: conversation.generation,
      });
      setFeedback(action === 'pause' ? 'Human takeover is active.' : 'Conversation released; customer consent remains required.');
      await refresh();
    } catch { setError('Automation state was not confirmed. Refresh before trying again.'); }
    finally { setBusy(null); }
  }
  async function openHuman(conversationId:string) {
    if(!canHumanRead||busy)return;
    setHumanMessages(null);setHumanReply('');setHumanConversation(conversationId);setBusy(conversationId);
    try{setHumanMessages(await api.aiHumanMessages(conversationId));}catch{setError('Human takeover scope is unavailable.');}finally{setBusy(null);}
  }
  async function sendHuman() {
    if(!canHumanReply||!humanConversation||!humanMessages||!humanReply.trim()||busy)return;
    if(!window.confirm('Queue this synthetic staff reply in the isolated Telegram fixture?'))return;
    const conversationId=humanConversation;
    setBusy(conversationId);setError(null);
    try{await api.replyAiHuman(conversationId,{operationId:crypto.randomUUID(),expectedGeneration:humanMessages.generation,expectedConsentEpoch:humanMessages.consentEpoch,text:humanReply});
      setHumanReply('');setHumanMessages(await api.aiHumanMessages(conversationId));setFeedback('Human reply queued; delivery remains consent and takeover gated.');}
    catch{setHumanMessages(null);setError('Reply not confirmed. Refresh the current takeover scope.');}finally{setBusy(null);}
  }
  async function resolveBookingReview(conversation: AiOperationsOverview['conversations'][number], sourceTurnId:string, outcome:'created'|'not_created') {
    if(!canReviewBooking||busy||!overview?.fixtureEnabled||conversation.status!=='paused_for_human')return;
    if(!window.confirm('Confirm you inspected this exact reserved booking in Core. This records only the outcome; it does not release automation or retry a booking.'))return;
    setBusy(sourceTurnId);setError(null);
    try{await api.resolveAiBookingReview(conversation.conversationId,{operationId:crypto.randomUUID(),sourceTurnId,expectedGeneration:conversation.generation,outcome});await refresh();}
    catch{setError('Core evidence did not confirm the selected outcome. Keep automation paused.');}finally{setBusy(null);}
  }
  async function reviewFailure(failure: AiOperationsOverview['failures'][number]) {
    if (!canOperate || busy || !overview?.fixtureEnabled || failure.reviewedAt) return;
    if (!window.confirm('Acknowledge that you reviewed this failure? This does not resolve, retry or resend anything, or release booking review.')) return;
    setBusy(failure.recordId); setFeedback(null); setError(null);
    try {
      await api.reviewAiFailure({operationId:crypto.randomUUID(),kind:failure.kind,recordId:failure.recordId,expectedRevision:failure.revision});
      setFeedback('Review recorded. The underlying failure remains unchanged.');
      await refresh();
    } catch { setError('Failure review was not confirmed. Refresh the record before trying again.'); }
    finally { setBusy(null); }
  }
  const run = overview?.runs.find(item => item.runId === selectedRun) ?? overview?.runs[0];
  return <div className="space-y-5">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><div className="text-xs font-mono tracking-widest uppercase text-on-surface-variant">BookAi / staff workspace</div>
        <h2 className="mt-1 text-2xl font-bold">AI Operations</h2>
        <p className="text-sm text-on-surface-variant mt-1">Telegram customer workflow, operational evidence and human oversight. No message contents or provider secrets.</p>
      </div>
      <button disabled={loading || !!busy} onClick={() => void refresh()} className="inline-flex gap-2 items-center px-4 py-2 rounded-lg border border-outline-variant bg-surface text-sm disabled:opacity-50">
        <RefreshCw className="w-4 h-4" /> Refresh
      </button>
    </div>
    {error && <div role="alert" className="rounded-lg border border-error/30 bg-error/10 p-3 text-sm text-error"><CircleAlert className="w-4 h-4 inline mr-2" />{error}</div>}
    {feedback && <div role="status" className="rounded-lg border border-outline-variant bg-surface p-3 text-sm"><CheckCircle2 className="w-4 h-4 inline mr-2" />{feedback}</div>}
    {loading && !overview && <p className="text-sm text-on-surface-variant" role="status">Loading operational evidence...</p>}
    {overview && <>
      <section className={panel + ' flex flex-wrap gap-4 items-center justify-between'}>
        <div className="flex items-center gap-3"><span className="rounded-lg bg-secondary-container p-2"><Activity className="w-5 h-5" /></span>
          <div className="font-semibold">SDK worker: <span className="capitalize">{overview.worker}</span>
            <p className="text-xs font-normal text-on-surface-variant">Official OpenAI Agents SDK · deterministic Core API authority</p></div></div>
        <span className="rounded-full bg-surface-container px-3 py-1 text-xs font-semibold">{overview.fixtureEnabled ? 'Isolated fixture mode' : 'Customer automation disabled'}</span>
      </section>
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-7 gap-2">
        {overview.components.map(component => <div key={component.name} className="rounded-lg border border-outline-variant bg-surface p-3">
          <p className="text-xs text-on-surface-variant capitalize">{human(component.name)}</p><p className="mt-1 font-semibold text-sm capitalize">{component.status}</p>
        </div>)}
      </div>
      <div className="grid gap-3 sm:grid-cols-3"><CountCard label="Normalized turns" items={overview.turns} /><CountCard label="Customer outbox" items={overview.outbox} /><CountCard label="Escalation tickets" items={overview.escalations} /></div>
      <section className={panel}>
        <h3 className="font-semibold text-lg">Customer conversations</h3>
        <p className="text-xs text-on-surface-variant mt-1">Latest 50 · opaque identifiers only. Takeover invalidates queued automated turns and responses.</p>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-sm"><thead className="text-xs uppercase text-on-surface-variant"><tr><th className="pb-2">Conversation</th><th>Status</th><th>Consent</th><th>Updated</th>{canOperate && <th>Oversight</th>}</tr></thead>
            <tbody>{overview.conversations.map(item => <tr key={item.conversationId} className="border-t border-outline-variant">
              <td className="py-3 pr-3 font-mono" title={item.conversationId}>{short(item.conversationId)}</td>
              <td className="capitalize pr-3">{human(item.status)}{item.requiresBookingReview && <span className="block text-xs text-error font-semibold">Booking review required</span>}{canReviewBooking && item.status==='paused_for_human' && overview.fixtureEnabled && item.bookingReviewTurnIds.map(turnId=><div key={turnId} className="mt-1 text-xs"><span className="font-mono" title={turnId}>{short(turnId)}</span> <button disabled={!!busy} onClick={()=>void resolveBookingReview(item,turnId,'created')} className="underline">Created</button> / <button disabled={!!busy} onClick={()=>void resolveBookingReview(item,turnId,'not_created')} className="underline">Not created</button></div>)}</td><td className="capitalize pr-3">{human(item.consent)}</td><td className="pr-3 whitespace-nowrap text-xs">{time(item.updatedAt)}</td>
              {canOperate && <td>{overview.fixtureEnabled && (item.status === 'active' || item.status === 'paused_for_human') && <button
                className="inline-flex items-center gap-1 border border-outline-variant rounded-md px-2 py-1 disabled:opacity-50"
                disabled={!!busy} onClick={() => void change(item)}>{item.status === 'active' ? <><Pause className="w-3 h-3" /> Pause</> : <><Play className="w-3 h-3" /> Release</>}</button>}{canHumanRead&&overview.fixtureEnabled&&item.status==='paused_for_human'&&<button className="ml-2 underline text-xs" disabled={!!busy} onClick={()=>void openHuman(item.conversationId)}>Human messages</button>}</td>}
            </tr>)}</tbody></table>{!overview.conversations.length && <p className="py-4 text-sm text-on-surface-variant">No customer conversations recorded.</p>}
        </div>
      </section>
      {humanConversation&&humanMessages&&<section className={panel}>
        <h3 className="font-semibold">Current human takeover messages</h3>
        <p className="text-xs text-on-surface-variant">Sanitized text, current consent and takeover only. Synthetic fixture.</p>
        <div className="max-h-64 overflow-y-auto space-y-2 my-3">{humanMessages.messages.map(message=><div key={message.id} className="text-sm border-b border-outline-variant pb-2"><b>{message.direction==='inbound'?'Customer':'Staff'}</b> <span className="text-xs">{time(message.createdAt)} · {human(message.deliveryState)}</span><p className="whitespace-pre-wrap">{message.text}</p></div>)}</div>
        {canHumanReply&&<div className="flex gap-2"><textarea className="border rounded p-2 flex-1" maxLength={1000} value={humanReply} onChange={event=>setHumanReply(event.target.value)} placeholder="Synthetic staff reply"/><button disabled={!!busy||!humanReply.trim()} className="bg-primary text-on-primary rounded px-3" onClick={()=>void sendHuman()}>Queue reply</button></div>}
        <button className="text-xs underline mt-3" onClick={()=>{setHumanConversation(null);setHumanMessages(null);setHumanReply('');}}>Close</button>
      </section>}
      <section className={panel}>
        <h3 className="font-semibold text-lg">Booking draft oversight</h3>
        <p className="text-xs text-on-surface-variant mt-1">Latest 50 SDK checkpoints · scope comparison and inactivity deadline are informational, not confirmation or authorization.</p>
        {overview.drafts.length ? <div className="mt-4 overflow-x-auto"><table className="w-full text-left text-sm">
          <thead className="text-xs uppercase text-on-surface-variant"><tr><th>Workflow</th><th>Conversation</th><th>Status</th><th>Scope</th><th>Inactivity deadline</th></tr></thead>
          <tbody>{overview.drafts.map(item => <tr key={item.workflowId} className="border-t border-outline-variant">
            <td className="py-3 font-mono" title={item.workflowId}>{short(item.workflowId)}</td><td className="font-mono" title={item.conversationId}>{short(item.conversationId)}</td><td className="capitalize">{human(item.status)}</td>
            <td>{item.scopeMatches ? 'Scope matches' : 'Fenced'}</td><td className="text-xs whitespace-nowrap">{time(item.inactivityDeadline)}</td>
          </tr>)}</tbody></table></div> : <p className="mt-4 text-sm text-on-surface-variant">No persisted booking drafts.</p>}
      </section>
      <section className={panel}>
        <h3 className="font-semibold text-lg">Failures & dead letters</h3>
        <p className="text-xs text-on-surface-variant mt-1">Latest 50 · safe categories and opaque references. Acknowledgment records review only; resolve in Core or approved operator workflow. No replay button.</p>
        {overview.failures.length ? <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-sm"><thead className="text-xs uppercase text-on-surface-variant"><tr><th className="pb-2">Record</th><th>Source</th><th>Category</th><th>State</th><th>Updated</th><th>Review</th></tr></thead>
            <tbody>{overview.failures.map(item => <tr key={item.kind + item.recordId} className="border-t border-outline-variant">
              <td className="py-3 pr-3 font-mono" title={item.recordId}>{short(item.recordId)}</td><td className="capitalize">{human(item.kind)}</td>
              <td className="capitalize text-on-surface-variant">{human(item.category)}</td><td className="text-error">{human(item.state)}</td><td className="text-xs whitespace-nowrap">{time(item.updatedAt)}</td>
              <td className="pl-2 whitespace-nowrap">{item.reviewedAt ? <span className="text-xs">Reviewed {time(item.reviewedAt)}</span> : canOperate && overview.fixtureEnabled ? <button className="border border-outline-variant rounded-md px-2 py-1 text-xs disabled:opacity-50" disabled={!!busy} onClick={() => void reviewFailure(item)}>Acknowledge</button> : <span className="text-xs">Not reviewed</span>}</td>
            </tr>)}</tbody></table></div> : <p className="mt-4 text-sm text-on-surface-variant">No failed or dead-letter records.</p>}
      </section>
      <section className={panel}>
        <h3 className="font-semibold text-lg">Run evidence</h3>
        <p className="text-xs text-on-surface-variant mt-1">Latest 50 persisted response runs. Recorded node path only, not hidden reasoning.</p>
        {run ? <div className="mt-4 grid gap-4 lg:grid-cols-[1fr_1fr]">
          <div className="space-y-2 max-h-80 overflow-y-auto">{overview.runs.map(item => <button key={item.runId} onClick={() => setSelectedRun(item.runId)}
            className={'block w-full rounded-lg border px-3 py-2 text-left text-sm ' + (run.runId === item.runId ? 'border-primary bg-primary/5' : 'border-outline-variant')}>
              <span className="font-medium capitalize">{human(item.workflowType)}</span><span className="float-right text-xs capitalize">{item.status}</span><p className="mt-1 text-xs font-mono text-on-surface-variant">{item.directive}</p>
            </button>)}</div>
          <div className="bg-surface-container-low rounded-lg p-4 text-sm">
            <div className="flex gap-2 items-center font-semibold"><Workflow className="w-4 h-4" /> Run {short(run.runId)}</div>
            <dl className="grid grid-cols-2 gap-2 mt-3"><dt>Conversation</dt><dd className="font-mono">{short(run.conversationId)}</dd><dt>Version</dt><dd>{run.workflowVersion}</dd><dt>Duration</dt><dd>{run.durationMs === null ? '—' : run.durationMs + ' ms'}</dd><dt>Failure category</dt><dd>{run.errorCategory ?? 'None recorded'}</dd>
              <dt>Bound route</dt><dd>{run.decisionRoute ? human(run.decisionRoute) : 'Not recorded'}</dd>
              <dt>Classifier source</dt><dd>{run.classificationSource ?? 'Not recorded'}</dd></dl>
            <div className="mt-4 flex flex-wrap gap-2 items-center">{run.nodePath.map((node, index) => <span key={index} className="inline-flex gap-2 items-center">{index > 0 && <span aria-hidden="true">→</span>}<span className="rounded-md border border-outline-variant bg-surface px-2 py-1 text-xs font-mono">{node}</span></span>)}</div>
          </div>
        </div> : <p className="mt-4 text-sm text-on-surface-variant">No persisted runs. Start a synthetic fixture scenario to generate evidence.</p>}
      </section>
      {canOperate && overview.fixtureEnabled && <section className={panel}>
        <h3 className="font-semibold text-lg">Synthetic route lab</h3>
        <p className="text-xs text-on-surface-variant mt-1">Actual SDK routing with fixed mock model and synthetic input only. No booking, message, tool or network writes.</p>
        <div className="flex flex-wrap items-end gap-3 mt-4">
          <label className="text-sm flex flex-col gap-1">Scenario<select value={scenario} onChange={event => {setScenario(event.target.value as AiRouteLabScenario); setLabResult(null);}} disabled={labBusy}
            className="rounded-lg border border-outline-variant bg-surface p-2">
            <option value="missing_consent">Missing consent</option><option value="human_takeover">Human takeover</option>
            <option value="human_request">Explicit human request</option><option value="sdk_status">SDK status route</option>
          </select></label>
          <button disabled={labBusy} onClick={() => void runLab()} className="bg-primary text-on-primary rounded-lg px-4 py-2 text-sm disabled:opacity-50">{labBusy ? 'Running…' : 'Run synthetic check'}</button>
        </div>
        {labResult && <p role="status" className="mt-3 text-sm"><b>{labResult.passed ? 'Passed' : 'Failed'}</b> · Expected {human(labResult.expectedRoute)} · Actual {human(labResult.actualRoute)} · Mock model calls: {labResult.modelInvocations}</p>}
      </section>}
      <section className={panel}>
        <h3 className="font-semibold text-lg">Operator escalation queue</h3>
        <p className="text-xs text-on-surface-variant mt-1">Separate human workflow, all customer channels. Ticket metadata only; answers remain on the operator delivery path.</p>
        {escalations?.items.length ? <div className="mt-4 divide-y divide-outline-variant">{escalations.items.map(item =>
          <div key={item.ticketId} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm"><span className="font-mono" title={item.ticketId}>{short(item.ticketId)}</span><span className="capitalize">{human(item.category)}</span><span className="capitalize">{human(item.status)}</span><span className="text-xs">Delivery: {human(item.delivery.state)}</span></div>
        )}</div> : <p className="mt-4 text-sm text-on-surface-variant">No pending escalations.</p>}
        {escalations?.hasMore && <button disabled={loading} className="mt-3 text-sm underline" onClick={async () => {try {setEscalations(await api.aiEscalations(escalations.nextCursor ?? undefined));} catch {setError('Could not load the next escalation page.');}}}>Next page</button>}
      </section>
    </>}
  </div>;
}
