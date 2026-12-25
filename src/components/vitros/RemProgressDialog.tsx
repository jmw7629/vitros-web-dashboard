import { useAction } from 'convex/react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../../../convex/_generated/api';
import { completePriorStages, progressStages, validateProgress, type RemKind } from '../../../convex/remProgressContract';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../ui/dialog';
import { theme } from './SharedComponents';
import { RemTaskNotes } from './RemTaskNotes';

export type ProgressRecord = {id:string;serialNumber:string;itemType:string;currentStage:string;revision:number;notes:string;progress:Record<string,number|null>;updatedAt:string|null;engineerName:string|null};
type Detail = {record:ProgressRecord;engineers:{id:string;name:string;initials:string}[];canWrite:boolean;history:{id:string;engineerName:string;createdAt:string;stage:string;progress:Record<string,number|null>;notes:string}[]};
export const remInputStyle = {backgroundColor:theme.cardBg,color:theme.textPrimary,border:`1px solid ${theme.cardBorder}`};
const stamp = (s:string|null) => s ? new Date(s).toLocaleString() : 'No progress update yet';
export function RemProgressDialog({kind,recordId,title,initialNoteStage,moveTo,onClose,onSaved}:{kind:RemKind;recordId:string;title?:string;initialNoteStage?:string;/** Drafts a move to this stage; nothing is recorded until an engineer saves it. */moveTo?:string;onClose:()=>void;onSaved?:()=>void}) {
  const getDetail=useAction(api.remProgressActions.getDetail);
  const update=useAction(api.remProgressActions.updateProgress);
  const correct=useAction(api.remProgressActions.correctSerial);
  const [serialDraft,setSerialDraft]=useState<string|null>(null);const [serialReason,setSerialReason]=useState('');
  const [serialPending,setSerialPending]=useState<Parameters<typeof correct>[0]|null>(null);
  const [detail,setDetail]=useState<Detail|null>(null);
  const [progress,setProgress]=useState<Record<string,number|null>>({});
  const [stage,setStage]=useState('');const [notes,setNotes]=useState('');const [engineerId,setEngineerId]=useState('');
  const [busy,setBusy]=useState(false);const [loading,setLoading]=useState(true);const [error,setError]=useState('');const [message,setMessage]=useState('');
  const [pending,setPending]=useState<Parameters<typeof update>[0]|null>(null);
  const pendingMove=useRef(moveTo);
  const alive=useRef(true); const saving=useRef(false);
  const stages=progressStages(kind);
  const load=useCallback(async()=>{
    setLoading(true);setError('');
    try {const d=await getDetail({kind,recordId});if(!alive.current)return;setDetail(d);const move=d.canWrite?pendingMove.current:undefined;setProgress(move?completePriorStages(kind,d.record.progress,move):d.record.progress);setStage(move??d.record.currentStage);setNotes(d.record.notes);setEngineerId('');}
    catch(e){if(alive.current)setError(e instanceof Error?e.message:'Unable to load progress');}
    finally{if(alive.current)setLoading(false);}
  },[kind,recordId,getDetail]);
  useEffect(()=>{alive.current=true;void load();return()=>{alive.current=false;};},[load]);
  const save=async()=>{
    if(!detail||saving.current||!engineerId)return;
    saving.current=true;setBusy(true);setError('');setMessage('');
    try {
      validateProgress(kind,progress,stage);
      const command=pending??{kind,recordId,expectedRevision:detail.record.revision,engineerId,stage,progress:completePriorStages(kind,progress,stage),notes,correlationId:`rem-progress:${crypto.randomUUID()}`};
      setPending(command);
      const receipt=await update(command);
      if(!alive.current)return;
      pendingMove.current=undefined;setPending(null);setMessage(`Saved by ${receipt.record.engineerName} · ${stamp(receipt.createdAt)}`);
      await load();onSaved?.();
    } catch(e){if(alive.current)setError(e instanceof Error?e.message:'Save failed. Retry the same update.');}
    finally {saving.current=false;if(alive.current)setBusy(false);}
  };
  const saveSerial=async()=>{
    if(!detail||saving.current||!engineerId||serialDraft===null)return;
    saving.current=true;setBusy(true);setError('');setMessage('');
    try {
      const command=serialPending??{kind,recordId,expectedRevision:detail.record.revision,serialNumber:serialDraft,reason:serialReason,engineerId,correlationId:`rem-serial:${crypto.randomUUID()}`};
      setSerialPending(command);
      const receipt=await correct(command);
      if(!alive.current)return;
      setSerialPending(null);setSerialDraft(null);setSerialReason('');
      setMessage(`Serial corrected to ${receipt.record.serialNumber} by ${receipt.record.engineerName} · ${stamp(receipt.createdAt)}`);
      await load();onSaved?.();
    } catch(e){if(alive.current)setError(e instanceof Error?e.message:'Correction failed. Retry the same correction.');}
    finally {saving.current=false;if(alive.current)setBusy(false);}
  };
  const changed=detail && (stage!==detail.record.currentStage||notes!==detail.record.notes||JSON.stringify(progress)!==JSON.stringify(detail.record.progress));
  const canEdit=!!detail?.canWrite&&!busy&&!loading&&!pending;
  return <Dialog open onOpenChange={open=>{if(!open&&!busy)onClose();}}><DialogContent className="sm:max-w-3xl max-h-[90dvh] overflow-y-auto" style={{backgroundColor:theme.pageBg,color:theme.textPrimary}}>
    <DialogHeader><DialogTitle>{title??detail?.record.serialNumber??'REM progress'}</DialogTitle><DialogDescription>Update each stage independently. Select the engineer making this update. SAP progress is tracking only.</DialogDescription></DialogHeader>
    {loading&&<p role="status">Loading current progress…</p>}
    {error&&<div role="alert" className="rounded-lg border border-red-500 p-3 text-sm">{error}<button className="block mt-2 underline" disabled={busy} onClick={()=>{pendingMove.current=undefined;setPending(null);void load();}}>Reload latest record and discard draft</button></div>}
    {message&&<p role="status" className="text-emerald-400">{message}</p>}
    {detail&&<>
      {detail.canWrite&&(serialDraft===null
        ?<button type="button" className="text-sm underline decoration-indigo-400 underline-offset-4 min-h-11" disabled={!canEdit} onClick={()=>{setSerialDraft(detail.record.serialNumber);setSerialReason('');}}>Correct serial number</button>
        :<section aria-label="Correct serial number" className="rounded-xl border border-indigo-400 p-3 space-y-3">
          <label className="block text-sm font-semibold">Corrected serial number<input aria-label="Corrected serial number" className="block w-full rounded-lg p-3 mt-1 font-mono uppercase" style={remInputStyle} value={serialDraft} maxLength={120} disabled={busy||!!serialPending} onChange={e=>setSerialDraft(e.target.value.toUpperCase())}/></label>
          <label className="block text-sm font-semibold">Reason (required)<input aria-label="Reason for serial correction" className="block w-full rounded-lg p-3 mt-1" style={remInputStyle} value={serialReason} maxLength={500} placeholder="e.g. typo on intake form" disabled={busy||!!serialPending} onChange={e=>setSerialReason(e.target.value)}/></label>
          <p className="text-xs rw-sub">Choose the engineer below. Was {detail.record.serialNumber}; the change is recorded in history and the audit log.{kind==='analyzer'&&' VITROS serials are 8 digits starting with the model (e.g. 5600…).'} Fix the workbook too, or the next import treats the old serial as a separate unit.</p>
          <div className="flex gap-2"><button type="button" className="rounded-lg px-4 py-3 bg-indigo-600 text-white font-semibold disabled:opacity-40" disabled={busy||!engineerId||!serialReason.trim()||!serialDraft.trim()||(serialDraft.trim()===detail.record.serialNumber&&!serialPending)} onClick={()=>void saveSerial()}>{busy?'Saving…':serialPending?'Retry same correction':'Save serial'}</button>
          <button type="button" className="rounded-lg px-4 py-3 border border-slate-600" disabled={busy} onClick={()=>{setSerialDraft(null);setSerialPending(null);}}>Cancel</button></div>
        </section>)}
      <p className="text-sm rw-sub">{detail.record.itemType} · Revision {detail.record.revision}<br/>{detail.record.engineerName??'Imported record'} · {stamp(detail.record.updatedAt)}</p>
      <fieldset disabled={!canEdit} className="space-y-4 disabled:opacity-70">
        <label className="block text-sm font-semibold">Engineer (required)<select aria-label="Engineer" required className="block w-full rounded-lg p-3 mt-1" style={remInputStyle} value={engineerId} onChange={e=>setEngineerId(e.target.value)}><option value="">Select engineer…</option>{detail.engineers.map(e=><option key={e.id} value={e.id}>{e.name} ({e.initials})</option>)}</select></label>
        {detail.engineers.length===0&&<p role="alert">No active engineers are available. An administrator must activate an engineer.</p>}
        <label className="block text-sm font-semibold">Current stage<select aria-label="Current stage" className="block w-full rounded-lg p-3 mt-1" style={remInputStyle} value={stage} onChange={e=>{setStage(e.target.value);setProgress(p=>completePriorStages(kind,p,e.target.value));}}>{!stages.some(s=>s.label===stage)&&stage!=='Complete'&&<option value={stage}>{stage||'Unassigned'}</option>}{stages.map(s=><option key={s.key} value={s.label}>{kind==='lvcc'?s.label.replace('Packaging','Pack').replace('SAP Release','SAP'):s.label}</option>)}<option>Complete</option></select></label>
        <div className="grid sm:grid-cols-2 gap-x-8 gap-y-4">{stages.map(s=><label key={s.key} className="rw-rule block border-t pt-3"><span className="text-sm font-semibold">{s.label}</span><div className="flex items-center gap-2 mt-2"><input aria-label={`${s.label} percentage`} type="number" min={0} max={100} step={1} placeholder="Unreported" value={progress[s.key]??''} onChange={e=>setProgress(p=>({...p,[s.key]:e.target.value===''?null:Number(e.target.value)}))} className="w-24 p-2 rounded-lg" style={remInputStyle}/><span>%</span></div><input aria-label={`${s.label} progress slider`} className="w-full mt-3 accent-indigo-500" type="range" min={0} max={100} step={1} value={progress[s.key]??0} onChange={e=>setProgress(p=>({...p,[s.key]:Number(e.target.value)}))}/></label>)}</div>
        <p className="text-xs rw-sub">Blank means unreported. Choosing a stage completes earlier tasks. The selected task keeps its recorded percentage. Complete requires all stages at 100%.</p>
      </fieldset>
      {detail.record.notes&&<div className="rw-rule border-t pt-3"><div className="text-sm font-semibold mb-1">Operator notes</div><p className="text-sm whitespace-pre-wrap break-words">{detail.record.notes}</p></div>}
      {detail.canWrite&&<button type="button" className="rounded-lg px-4 py-3 bg-indigo-600 text-white font-semibold disabled:opacity-40" disabled={busy||loading||!engineerId||(!changed&&!pending)} onClick={()=>void save()}>{busy?'Saving…':pending?'Retry same update':'Save progress'}</button>}
      {!detail.canWrite&&<p>Read-only access. Your role cannot update REM progress.</p>}
      <RemTaskNotes kind={kind} recordId={recordId} initialStage={initialNoteStage??detail.record.currentStage} onChanged={onSaved} />
      <section><h3 className="font-semibold mb-2">Update history <span className="text-xs rw-sub">(latest 50)</span></h3>{detail.history.length===0?<p className="text-sm rw-sub">No attributed progress updates yet.</p>:detail.history.map(event=><details key={event.id} className="rw-rule border-t py-3"><summary className="cursor-pointer text-sm">{event.engineerName} · {stamp(event.createdAt)} · {event.stage}</summary><dl className="grid grid-cols-2 gap-2 text-xs mt-2">{stages.map(s=><div key={s.key}><dt>{s.label}</dt><dd>{event.progress[s.key]===null?'Unreported':`${event.progress[s.key]}%`}</dd></div>)}</dl>{event.notes&&<p className="text-sm whitespace-pre-wrap mt-2">{event.notes}</p>}</details>)}</section>
      <button type="button" onClick={onClose} disabled={busy} className="rounded-lg border border-slate-500 p-3">Close</button>
    </>}
  </DialogContent></Dialog>;
}
