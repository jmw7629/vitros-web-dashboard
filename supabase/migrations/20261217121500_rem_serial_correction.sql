-- Audited serial-number correction for REM records (typo fixes).
-- Optimistic revision check, idempotent by correlation id, before/after captured
-- in rem_progress_events and audit_log. VITROS serials keep their model prefix.
create or replace function public.correct_rem_serial(p_kind text,p_record_id uuid,p_expected_revision bigint,
 p_serial text,p_reason text,p_engineer_id uuid,p_actor text,p_correlation_id text)
returns jsonb language plpgsql security invoker set search_path=pg_catalog,public as $$
declare emp public.convex_employees%rowtype; ev public.rem_progress_events%rowtype;
 req jsonb; before jsonb; saved jsonb; serial text:=upper(btrim(p_serial)); model text; cur_rev bigint;
begin
 if coalesce(current_setting('request.jwt.claims',true),'{}')::jsonb->>'role' is distinct from 'service_role' then raise exception 'service_role required'; end if;
 if p_kind is null or p_kind not in ('analyzer','vision','lvcc') or p_record_id is null or p_expected_revision is null or p_expected_revision<0
 or coalesce(serial,'') !~ '^[A-Z0-9][A-Z0-9._/ -]{0,119}$' or coalesce(btrim(p_reason),'')='' or length(p_reason)>500
 or coalesce(btrim(p_actor),'')='' or length(p_actor)>200 or coalesce(p_correlation_id,'')!~'^[A-Za-z0-9:._-]{1,180}$'
 then raise exception 'Invalid serial correction'; end if;
 req:=jsonb_build_object('action','serial_correction','kind',p_kind,'recordId',p_record_id,'expectedRevision',p_expected_revision,'serial',serial,'reason',btrim(p_reason),'engineerId',p_engineer_id,'actor',p_actor);
 perform pg_advisory_xact_lock(hashtextextended('rem-full-workbook-finalize',0));
 perform pg_advisory_xact_lock(hashtextextended(p_correlation_id,0));
 select * into ev from public.rem_progress_events where correlation_id=p_correlation_id;
 if found then
  if ev.request<>req then raise exception 'REM idempotency conflict'; end if;
  return jsonb_build_object('duplicate',true,'record',ev.after_value,'eventId',ev.id,'createdAt',ev.created_at);
 end if;
 select * into emp from public.rem_lock_active_engineer(p_engineer_id);
 if not found then raise exception 'Choose an active engineer'; end if;
 if p_kind='lvcc' then
  perform pg_advisory_xact_lock(hashtextextended('rem-lvcc|'||serial,0));
  select progress_revision,public.rem_progress_snapshot(p_kind,to_jsonb(l.*)) into cur_rev,before from public.rem_lvcc l where id=p_record_id for update;
  if not found then raise exception 'REM record not found'; end if;
  if cur_rev<>p_expected_revision then raise exception 'REM revision conflict'; end if;
  if exists(select 1 from public.rem_lvcc where upper(btrim(serial_number))=serial and id<>p_record_id) then raise exception 'Serial already exists'; end if;
  update public.rem_lvcc set serial_number=serial,progress_updated_at=clock_timestamp(),progress_engineer_name=emp.name
  where id=p_record_id returning public.rem_progress_snapshot(p_kind,to_jsonb(rem_lvcc.*)) into saved;
 else
  perform pg_advisory_xact_lock(hashtextextended('rem-analyzer|'||serial,0));
  select progress_revision,analyzer_type,public.rem_progress_snapshot(p_kind,to_jsonb(a.*)) into cur_rev,model,before from public.rem_analyzers a where id=p_record_id for update;
  if not found then raise exception 'REM record not found'; end if;
  if cur_rev<>p_expected_revision then raise exception 'REM revision conflict'; end if;
  if model in ('3600','5600','7600') and (serial !~ '^\d{8}$' or left(serial,4)<>model) then raise exception 'Invalid serial correction'; end if;
  if exists(select 1 from public.rem_analyzers where upper(btrim(serial_number))=serial and id<>p_record_id) then raise exception 'Serial already exists'; end if;
  update public.rem_analyzers set serial_number=serial,progress_updated_at=clock_timestamp(),progress_engineer_name=emp.name
  where id=p_record_id returning public.rem_progress_snapshot(p_kind,to_jsonb(rem_analyzers.*)) into saved;
 end if;
 if before->>'serialNumber' = serial then raise exception 'Serial is unchanged'; end if;
 insert into public.rem_progress_events(kind,record_id,revision,engineer_id,engineer_name,actor,correlation_id,request,before_value,after_value)
 values(p_kind,p_record_id,(saved->>'revision')::bigint,emp.id,emp.name,p_actor,p_correlation_id,req,before,saved) returning * into ev;
 insert into public.audit_log(action,entity_type,entity_id,user_name,details,old_value,new_value,correlation_id)
 values('REM_SERIAL_CORRECTION',p_kind,p_record_id::text,p_actor,
  jsonb_build_object('from',before->>'serialNumber','to',serial,'reason',btrim(p_reason),'engineerId',emp.id,'engineerName',emp.name),before,saved,p_correlation_id);
 return jsonb_build_object('duplicate',false,'record',saved,'eventId',ev.id,'createdAt',ev.created_at);
end $$;
revoke all on function public.correct_rem_serial(text,uuid,bigint,text,text,uuid,text,text) from public,anon,authenticated;
grant execute on function public.correct_rem_serial(text,uuid,bigint,text,text,uuid,text,text) to service_role;
