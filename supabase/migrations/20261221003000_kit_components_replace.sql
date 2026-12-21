-- Audited replacement of a kit's component list (e.g. from the Integrated BOM
-- "Required" sheets). Optimistic check against the kit revision the editor saw,
-- idempotent by correlation id, before/after captured in audit_log.
create or replace function public.replace_kit_components(p_kit_id text,p_expected_revision text,
 p_components jsonb,p_revision text,p_reason text,p_actor text,p_correlation_id text)
returns jsonb language plpgsql security invoker set search_path=pg_catalog,public as $$
declare k record; prior record; line jsonb;
begin
 if coalesce(current_setting('request.jwt.claims',true),'{}')::jsonb->>'role' is distinct from 'service_role' then raise exception 'service_role required'; end if;
 if coalesce(btrim(p_kit_id),'')='' or btrim(p_revision)=btrim(coalesce(p_expected_revision,'')) or jsonb_typeof(p_components)<>'array' or jsonb_array_length(p_components) not between 1 and 500
 or p_expected_revision is null or coalesce(btrim(p_revision),'')='' or length(p_revision)>40
 or coalesce(btrim(p_reason),'')='' or length(p_reason)>500 or coalesce(btrim(p_actor),'')='' or length(p_actor)>200
 or coalesce(p_correlation_id,'')!~'^[A-Za-z0-9:._-]{1,180}$' then raise exception 'Invalid kit update'; end if;
 for line in select * from jsonb_array_elements(p_components) loop
  if coalesce(line->>'partNumber','') !~ '^[A-Z0-9][A-Z0-9._/-]{0,59}$' or jsonb_typeof(line->'qtyRequired')<>'number'
  or (line->>'qtyRequired')::numeric<=0 or (line->>'qtyRequired')::numeric<>trunc((line->>'qtyRequired')::numeric)
  then raise exception 'Invalid kit update'; end if;
 end loop;
 perform pg_advisory_xact_lock(hashtextextended('kit-components|'||p_correlation_id,0));
 select * into prior from public.audit_log where correlation_id=p_correlation_id and action='KIT_COMPONENTS_REPLACE' limit 1;
 if found then
  if prior.new_value->'components' is distinct from p_components then raise exception 'Kit idempotency conflict'; end if;
  return jsonb_build_object('duplicate',true,'kitId',p_kit_id,'revision',prior.new_value->>'revision');
 end if;
 select id,kit_id,name,revision,components into k from public.kits where id::text=p_kit_id for update;
 if not found then raise exception 'Kit not found'; end if;
 if coalesce(nullif(btrim(k.revision::text),''),'1') is distinct from btrim(p_expected_revision) then raise exception 'Kit revision conflict'; end if;
 update public.kits set components=p_components,revision=btrim(p_revision) where id=k.id;
 insert into public.audit_log(action,entity_type,entity_id,user_name,details,old_value,new_value,correlation_id)
 values('KIT_COMPONENTS_REPLACE','kit',k.id::text,p_actor,
  jsonb_build_object('kitId',k.kit_id,'name',k.name,'reason',btrim(p_reason),'lines',jsonb_array_length(p_components)),
  jsonb_build_object('revision',k.revision,'components',k.components),
  jsonb_build_object('revision',btrim(p_revision),'components',p_components),p_correlation_id);
 return jsonb_build_object('duplicate',false,'kitId',p_kit_id,'revision',btrim(p_revision));
end $$;
revoke all on function public.replace_kit_components(text,text,jsonb,text,text,text,text) from public,anon,authenticated;
grant execute on function public.replace_kit_components(text,text,jsonb,text,text,text,text) to service_role;
