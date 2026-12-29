-- Store committee sync passwords as encrypted, recoverable Supabase Vault secrets.
-- Only the server-side service_role can call these functions. Do not grant anon/authenticated.
create or replace function public.committee_vault_store(p_code text, p_password text)
returns void
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_name text;
  v_id uuid;
begin
  if p_code is null or p_code !~ '^[A-HJ-NP-Z2-9]{16}$' then
    raise exception 'INVALID_COMMITTEE_CODE';
  end if;
  if p_password is null or length(p_password) < 1 or length(p_password) > 128 then
    raise exception 'INVALID_COMMITTEE_PASSWORD';
  end if;

  v_name := 'committee_password_' || p_code;

  select ds.id into v_id
  from vault.decrypted_secrets as ds
  where ds.name = v_name
  limit 1;

  if v_id is null then
    perform vault.create_secret(
      p_password,
      v_name,
      'Committee synchronization password for code ' || p_code,
      null::uuid
    );
  else
    perform vault.update_secret(
      v_id,
      p_password,
      v_name,
      'Committee synchronization password for code ' || p_code,
      null::uuid
    );
  end if;
end;
$function$;

create or replace function public.committee_vault_delete(p_code text)
returns void
language plpgsql
security invoker
set search_path = ''
as $function$
begin
  if p_code is null or p_code !~ '^[A-HJ-NP-Z2-9]{16}$' then
    raise exception 'INVALID_COMMITTEE_CODE';
  end if;

  delete from vault.secrets
  where name = 'committee_password_' || p_code;
end;
$function$;

revoke all on function public.committee_vault_store(text, text) from public;
revoke all on function public.committee_vault_store(text, text) from anon, authenticated;
grant execute on function public.committee_vault_store(text, text) to service_role;

revoke all on function public.committee_vault_delete(text) from public;
revoke all on function public.committee_vault_delete(text) from anon, authenticated;
grant execute on function public.committee_vault_delete(text) to service_role;
