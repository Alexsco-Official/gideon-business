-- Batch 2, step 2B: audit log (applied 2026-11-11)

create table public.audit_log (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  actor_id uuid,
  actor_role text,
  action text not null check (action in ('insert', 'update', 'delete')),
  table_name text not null,
  record_id uuid,
  old_data jsonb,
  new_data jsonb,
  created_at timestamptz not null default now()
);

create index audit_log_business_time_idx on public.audit_log (business_id, created_at desc);
create index audit_log_record_idx on public.audit_log (table_name, record_id);

alter table public.audit_log enable row level security;

revoke all on public.audit_log from anon, authenticated;
grant select on public.audit_log to authenticated;

create policy audit_log_select on public.audit_log
  for select to authenticated
  using (public.has_business_role(business_id, array['owner','admin']));

create or replace function public.log_audit()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  rec jsonb;
  old_rec jsonb;
  bid uuid;
  rid uuid;
  actor uuid := (select auth.uid());
  arole text;
begin
  if tg_op = 'DELETE' then
    rec := to_jsonb(old);
    old_rec := rec;
  else
    rec := to_jsonb(new);
    if tg_op = 'UPDATE' then
      old_rec := to_jsonb(old);
      if old_rec = rec then
        return null;
      end if;
    end if;
  end if;

  rid := (rec ->> 'id')::uuid;

  if tg_table_name = 'businesses' then
    bid := rid;
  elsif tg_table_name = 'sale_items' then
    select s.business_id into bid from public.sales s where s.id = (rec ->> 'sale_id')::uuid;
  else
    bid := (rec ->> 'business_id')::uuid;
  end if;

  if bid is null then
    return null;
  end if;

  if actor is not null then
    select p.role into arole from public.profiles p where p.id = actor and p.business_id = bid;
  end if;

  insert into public.audit_log (business_id, actor_id, actor_role, action, table_name, record_id, old_data, new_data)
  values (
    bid, actor, arole, lower(tg_op), tg_table_name, rid,
    case when tg_op in ('UPDATE', 'DELETE') then old_rec end,
    case when tg_op in ('INSERT', 'UPDATE') then rec end
  );
  return null;
end;
$$;

revoke all on function public.log_audit() from public, anon, authenticated;

create trigger sales_audit after insert or update or delete on public.sales
  for each row execute function public.log_audit();
create trigger sale_items_audit after insert or update or delete on public.sale_items
  for each row execute function public.log_audit();
create trigger expenses_audit after insert or update or delete on public.expenses
  for each row execute function public.log_audit();
create trigger transactions_audit after insert or update or delete on public.transactions
  for each row execute function public.log_audit();
create trigger debts_audit after insert or update or delete on public.debts
  for each row execute function public.log_audit();
create trigger products_audit after insert or update or delete on public.products
  for each row execute function public.log_audit();
create trigger inventory_movements_audit after insert or update or delete on public.inventory_movements
  for each row execute function public.log_audit();
create trigger businesses_audit after insert or update or delete on public.businesses
  for each row execute function public.log_audit();
create trigger profiles_audit after insert or update or delete on public.profiles
  for each row execute function public.log_audit();

-- agent_logs: browsers can no longer write. Only the server can add entries.
drop policy if exists logs_insert on public.agent_logs;
