import { ConvexError, v } from 'convex/values';
import { action } from './_generated/server';
import { requireCapability } from './authGuard';
import { publishRealtimePulse } from './realtimePulsePublisher';
import { analyzerKind, LVCC_TYPES, recordSnapshot, validateProgress } from './remProgressContract';

declare const process: { env: Record<string, string | undefined> };
const kind = v.union(v.literal('analyzer'), v.literal('vision'), v.literal('lvcc'));
const progress = v.record(v.string(), v.union(v.number(), v.null()));
const record = v.object({startDate:v.union(v.string(),v.null()),endDate:v.union(v.string(),v.null()),id:v.string(),serialNumber:v.string(),itemType:v.string(),currentStage:v.string(),revision:v.number(),notes:v.string(),progress,updatedAt:v.union(v.string(),v.null()),engineerName:v.union(v.string(),v.null())});
const engineer = v.object({id:v.string(),name:v.string(),initials:v.string()});
const receipt = v.object({duplicate:v.boolean(),record,eventId:v.string(),createdAt:v.string()});
function uuid(value:string) { if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)) throw new ConvexError('Invalid record or engineer ID'); }
async function request(resource:string, body?:unknown) {
  const url=process.env.SUPABASE_URL; const key=process.env.SUPABASE_SERVICE_ROLE_KEY;
  if(!url||!key) throw new ConvexError('REM progress service is unavailable');
  const response=await fetch(`${url.replace(/\/$/,'')}/rest/v1/${resource}`,{method:body===undefined?'GET':'POST',headers:{apikey:key,Authorization:`Bearer ${key}`,'Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});
  if(!response.ok) {
    const raw=await response.text();
    const safe=['revision conflict','idempotency conflict','Choose an active engineer','already exists','Complete requires','Invalid REM stage','REM record not found','Note already acknowledged','Task note not found','Invalid task note','Serial already exists','Serial is unchanged','Invalid serial correction'];
    const match=safe.find(s=>raw.includes(s));
    throw new ConvexError(match ? `REM ${match}. Reload the record if needed.` : `REM progress request failed (${response.status})`);
  }
  return await response.json();
}
async function engineers() {
  const rows=await request('convex_employees?select=id,name,initials&active=is.true&order=name.asc&limit=500');
  if(!Array.isArray(rows)) throw new ConvexError('Engineer directory unavailable');
  return rows.map(r=>({id:String(r.id),name:String(r.name),initials:String(r.initials??'')}));
}
export const listEngineers = action({args:{},returns:v.array(engineer),handler:async(ctx)=>{await requireCapability(ctx,'rem.read'); return engineers();}});
export const getDetail = action({
  args:{kind,recordId:v.string()},
  returns:v.object({record,engineers:v.array(engineer),canWrite:v.boolean(),history:v.array(v.object({id:v.string(),engineerName:v.string(),createdAt:v.string(),stage:v.string(),progress,notes:v.string()}))}),
  handler:async(ctx,args)=>{
    await requireCapability(ctx,'rem.read'); uuid(args.recordId);
    let canWrite=true; try { await requireCapability(ctx,'rem.write'); } catch(e) { if(!/capability|role policy/i.test(String(e))) throw e; canWrite=false; }
    const table=args.kind==='lvcc'?'rem_lvcc':'rem_analyzers';
    const [rows,staff,events]=await Promise.all([request(`${table}?id=eq.${args.recordId}&select=*&limit=1`),engineers(),request(`rem_progress_events?kind=eq.${args.kind}&record_id=eq.${args.recordId}&select=id,engineer_name,created_at,after_value&order=revision.desc&limit=50`)]);
    if(!Array.isArray(rows)||rows.length!==1||!Array.isArray(events)) throw new ConvexError('REM record not found');
    if(args.kind !== 'lvcc' && analyzerKind(String(rows[0].analyzer_type)) !== args.kind) throw new ConvexError('REM record not found');
    return {record:recordSnapshot(args.kind,rows[0]),engineers:staff,canWrite,history:events.map(e=>({id:String(e.id),engineerName:String(e.engineer_name),createdAt:String(e.created_at),stage:String(e.after_value.currentStage),progress:e.after_value.progress,notes:String(e.after_value.notes??'')}))};
  }
});
export const updateProgress=action({
  args:{kind,recordId:v.string(),expectedRevision:v.number(),engineerId:v.string(),stage:v.string(),progress,notes:v.string(),correlationId:v.string()},returns:receipt,
  handler:async(ctx,args)=>{
    const actor=await requireCapability(ctx,'rem.write'); uuid(args.recordId); uuid(args.engineerId);
    if(!Number.isSafeInteger(args.expectedRevision)||args.expectedRevision<0) throw new ConvexError('Invalid revision');
    if(args.notes.length>4000||! /^[A-Za-z0-9:._-]{1,180}$/.test(args.correlationId)) throw new ConvexError('Invalid notes or request identifier');
    try { validateProgress(args.kind,args.progress,args.stage); }
    catch (error) { throw new ConvexError(error instanceof Error ? error.message : 'Invalid REM progress'); }
    const result=await request('rpc/apply_rem_progress_update',{p_kind:args.kind,p_record_id:args.recordId,p_expected_revision:args.expectedRevision,p_engineer_id:args.engineerId,p_stage:args.stage,p_progress:args.progress,p_notes:args.notes,p_actor:actor,p_correlation_id:args.correlationId});
    await publishRealtimePulse(ctx); return result;
  }
});
export const createLvcc=action({
  args:{serialNumber:v.string(),itemType:v.string(),batchNumber:v.string(),engineerId:v.string(),notes:v.string(),correlationId:v.string()},returns:receipt,
  handler:async(ctx,args)=>{
    const actor=await requireCapability(ctx,'rem.write'); uuid(args.engineerId);
    if(!args.serialNumber.trim()||args.serialNumber.length>120||args.batchNumber.length>120||args.notes.length>4000||!(LVCC_TYPES as readonly string[]).includes(args.itemType)||! /^[A-Za-z0-9:._-]{1,180}$/.test(args.correlationId)) throw new ConvexError('Invalid LVCC record');
    const result=await request('rpc/create_rem_lvcc_record',{p_serial:args.serialNumber.trim(),p_type:args.itemType,p_batch:args.batchNumber.trim(),p_engineer_id:args.engineerId,p_notes:args.notes,p_actor:actor,p_correlation_id:args.correlationId});
    await publishRealtimePulse(ctx);return result;
  }
});

export const createAnalyzer=action({
  args:{family:v.union(v.literal('VITROS'),v.literal('VISION')),serialNumber:v.string(),analyzerType:v.string(),productionOrder:v.union(v.number(),v.null()),engineerId:v.string(),notes:v.string(),correlationId:v.string()},returns:receipt,
  handler:async(ctx,args)=>{
    const actor=await requireCapability(ctx,'rem.write'); uuid(args.engineerId);
    const serial=args.serialNumber.trim().toUpperCase();
    const validModel=args.family==='VISION'?args.analyzerType==='VISION':['3600','5600','7600'].includes(args.analyzerType);
    if(!validModel || !/^[A-Z0-9][A-Z0-9._-]{0,119}$/.test(serial)
      || args.family==='VITROS' && (!/^\d{8}$/.test(serial)||!serial.startsWith(args.analyzerType))
      || args.productionOrder!==null && (!Number.isSafeInteger(args.productionOrder)||args.productionOrder<0||args.productionOrder>1_000_000)
      || args.notes.length>4000 || !/^[A-Za-z0-9:._-]{1,180}$/.test(args.correlationId)) throw new ConvexError('Invalid analyzer registration');
    const result=await request('rpc/create_rem_analyzer_record',{p_family:args.family,p_serial:serial,p_type:args.analyzerType,p_production_order:args.productionOrder,p_engineer_id:args.engineerId,p_notes:args.notes,p_actor:actor,p_correlation_id:args.correlationId});
    await publishRealtimePulse(ctx);return result;
  }
});

export const correctSerial=action({
  args:{kind,recordId:v.string(),expectedRevision:v.number(),serialNumber:v.string(),reason:v.string(),engineerId:v.string(),correlationId:v.string()},returns:receipt,
  handler:async(ctx,args)=>{
    const actor=await requireCapability(ctx,'rem.write'); uuid(args.recordId); uuid(args.engineerId);
    const serial=args.serialNumber.trim().toUpperCase();
    if(!Number.isSafeInteger(args.expectedRevision)||args.expectedRevision<0
      || !/^[A-Z0-9][A-Z0-9._/ -]{0,119}$/.test(serial) || !args.reason.trim() || args.reason.length>500
      || !/^[A-Za-z0-9:._-]{1,180}$/.test(args.correlationId)) throw new ConvexError('Invalid serial correction');
    const result=await request('rpc/correct_rem_serial',{p_kind:args.kind,p_record_id:args.recordId,p_expected_revision:args.expectedRevision,p_serial:serial,p_reason:args.reason.trim(),p_engineer_id:args.engineerId,p_actor:actor,p_correlation_id:args.correlationId});
    await publishRealtimePulse(ctx);return result;
  }
});

const taskNote = v.object({id:v.string(),stage:v.string(),content:v.string(),engineerName:v.string(),createdAt:v.string(),acknowledgedAt:v.union(v.string(),v.null()),acknowledgedBy:v.union(v.string(),v.null())});
const taskNoteReceipt = v.object({duplicate:v.boolean(),note:taskNote});
function noteSnapshot(r:Record<string,unknown>){return {id:String(r.id),stage:String(r.stage),content:String(r.content),engineerName:String(r.engineer_name),createdAt:String(r.created_at),acknowledgedAt:r.acknowledged_at==null?null:String(r.acknowledged_at),acknowledgedBy:r.acknowledged_by==null?null:String(r.acknowledged_by)};}
function noteRequest(recordId:string,engineerId:string,correlationId:string){uuid(recordId);uuid(engineerId);if(!/^[A-Za-z0-9:._-]{1,180}$/.test(correlationId))throw new ConvexError('Invalid task note request');}
export const listTaskNotes=action({
  args:{kind,recordId:v.string()},returns:v.object({notes:v.array(taskNote),engineers:v.array(engineer),canWrite:v.boolean()}),
  handler:async(ctx,args)=>{
    await requireCapability(ctx,'rem.read');uuid(args.recordId);
    const table=args.kind==='lvcc'?'rem_lvcc':'rem_analyzers';
    const rows=await request(`${table}?id=eq.${args.recordId}&select=id${args.kind==='lvcc'?'':',analyzer_type'}&limit=1`);
    if(!Array.isArray(rows)||rows.length!==1||args.kind!=='lvcc'&&analyzerKind(String(rows[0].analyzer_type))!==args.kind)throw new ConvexError('REM record not found');
    let canWrite=true;try{await requireCapability(ctx,'rem.write');}catch(e){if(!/capability|role policy/i.test(String(e)))throw e;canWrite=false;}
    const [notes,staff]=await Promise.all([request(`rem_task_notes?kind=eq.${args.kind}&record_id=eq.${args.recordId}&select=id,stage,content,engineer_name,created_at,acknowledged_at,acknowledged_by&order=acknowledged_at.desc.nullsfirst,created_at.desc&limit=200`),engineers()]);
    if(!Array.isArray(notes))throw new ConvexError('Task notes unavailable');
    return {notes:notes.map(noteSnapshot),engineers:staff,canWrite};
  }
});
export const addTaskNote=action({
  args:{kind,recordId:v.string(),stage:v.string(),content:v.string(),engineerId:v.string(),correlationId:v.string()},returns:taskNoteReceipt,
  handler:async(ctx,args)=>{
    const actor=await requireCapability(ctx,'rem.write');noteRequest(args.recordId,args.engineerId,args.correlationId);
    if(!args.stage.trim()||args.stage.length>120||!args.content.trim()||args.content.length>4000)throw new ConvexError('Invalid task note');
    const result=await request('rpc/add_rem_task_note',{p_kind:args.kind,p_record_id:args.recordId,p_stage:args.stage,p_content:args.content.trim(),p_engineer_id:args.engineerId,p_actor:actor,p_correlation_id:args.correlationId});
    await publishRealtimePulse(ctx);return result;
  }
});
export const acknowledgeTaskNote=action({
  args:{kind,recordId:v.string(),noteId:v.string(),engineerId:v.string(),correlationId:v.string()},returns:taskNoteReceipt,
  handler:async(ctx,args)=>{
    const actor=await requireCapability(ctx,'rem.write');noteRequest(args.recordId,args.engineerId,args.correlationId);uuid(args.noteId);
    const result=await request('rpc/acknowledge_rem_task_note',{p_kind:args.kind,p_record_id:args.recordId,p_note_id:args.noteId,p_engineer_id:args.engineerId,p_actor:actor,p_correlation_id:args.correlationId});
    await publishRealtimePulse(ctx);return result;
  }
});
