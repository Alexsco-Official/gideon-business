-- Phase 4A: customers and suppliers (Gideon Business)
-- Adds two tables, role policies, audit triggers, same-business checks,
-- a link from sales to customers, and a server function that turns a lead into a customer.
-- Existing behaviour does not change. sales.customer_name stays as it is.

-- 1. Customers
create table public.customers (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  lead_id uuid references public.leads(id) on delete set null,
  name text not null check (length(btrim(name)) between 1 and 200),
  phone text check (phone is null or length(phone) <= 40),
  email text check (email is null or length(email) <= 254),
  address text check (address is null or length(address) <= 500),
  notes text check (notes is null or length(notes) <= 2000),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index customers_business_name_idx on public.customers (business_id, lower(name));
create unique index customers_lead_unique_idx on public.customers (lead_id) where lead_id is not null;

-- 2. Suppliers
create table public.suppliers (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 200),
  phone text check (phone is null or length(phone) <= 40),
  email text check (email is null or length(email) <= 254),
  address text check (address is null or length(address) <= 500),
  notes text check (notes is null or length(notes) <= 2000),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index suppliers_business_name_idx on public.suppliers (business_id, lower(name));

-- 3. Row level security
alter table public.customers enable row level security;
alter table public.suppliers enable row level security;

revoke all on public.customers from anon, authenticated;
revoke all on public.suppliers from anon, authenticated;
grant select, insert, update, delete on public.customers to authenticated;
grant select, insert, update, delete on public.suppliers to authenticated;

-- customers: all members read, sales and office roles write, owner and admin delete
create policy customers_select on public.customers for select to authenticated
  using (public.is_business_member(business_id));
create policy customers_insert on public.customers for insert to authenticated
  with check (public.has_business_role(business_id, array['owner','admin','manager','staff','agent','accountant']));
create policy customers_update on public.customers for update to authenticated
  using (public.has_business_role(business_id, array['owner','admin','manager','staff','agent','accountant']))
  with check (public.has_business_role(business_id, array['owner','admin','manager','staff','agent','accountant']));
create policy customers_delete on public.customers for delete to authenticated
  using (public.has_business_role(business_id, array['owner','admin']));

-- suppliers: all members read, stock and finance roles write, owner and admin delete
create policy suppliers_select on public.suppliers for select to authenticated
  using (public.is_business_member(business_id));
create policy suppliers_insert on public.suppliers for insert to authenticated
  with check (public.has_business_role(business_id, array['owner','admin','manager','staff','accountant']));
create policy suppliers_update on public.suppliers for update to authenticated
  using (public.has_business_role(business_id, array['owner','admin','manager','staff','accountant']))
  with check (public.has_business_role(business_id, array['owner','admin','manager','staff','accountant']));
create policy suppliers_delete on public.suppliers for delete to authenticated
  using (public.has_business_role(business_id, array['owner','admin']));

-- 4. Triggers: updated_at, audit log, same-business checks
create trigger customers_touch before update on public.customers
  for each row execute function public.touch_updated_at();
create trigger suppliers_touch before update on public.suppliers
  for each row execute function public.touch_updated_at();

create trigger customers_audit after insert or update or delete on public.customers
  for each row execute function public.log_audit();
create trigger suppliers_audit after insert or update or delete on public.suppliers
  for each row execute function public.log_audit();

create trigger customers_lead_same_business
  before insert or update of lead_id, business_id on public.customers
  for each row execute function public.enforce_same_business('lead_id', 'leads');

-- 5. Link sales to a customer (the customer_name text stays)
alter table public.sales
  add column customer_id uuid references public.customers(id) on delete set null;

create index sales_customer_idx on public.sales (customer_id) where customer_id is not null;

create trigger sales_customer_same_business
  before insert or update of customer_id, business_id on public.sales
  for each row execute function public.enforce_same_business('customer_id', 'customers');

-- 6. Turn a lead into a customer (safe to run twice, returns the same customer)
create or replace function public.convert_lead_to_customer(p_lead_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := (select auth.uid());
  v_bid uuid;
  v_role text;
  v_lead public.leads%rowtype;
  v_cid uuid;
begin
  if v_uid is null then
    raise exception 'Please sign in again.' using errcode = '28000';
  end if;

  select p.business_id, p.role into v_bid, v_role
  from public.profiles p where p.id = v_uid;

  if v_bid is null then
    raise exception 'No business was found for this account.' using errcode = '42501';
  end if;

  if v_role is null or not (v_role = any (array['owner','admin','manager','staff','agent','accountant'])) then
    raise exception 'Your role cannot add customers.' using errcode = '42501';
  end if;

  select * into v_lead from public.leads where id = p_lead_id and business_id = v_bid;
  if not found then
    raise exception 'That lead could not be found.';
  end if;

  select c.id into v_cid from public.customers c
  where c.lead_id = p_lead_id and c.business_id = v_bid;

  if v_cid is null then
    insert into public.customers (business_id, lead_id, name, phone, email, notes)
    values (
      v_bid,
      p_lead_id,
      left(coalesce(nullif(btrim(v_lead.name), ''), nullif(btrim(v_lead.phone), ''), nullif(btrim(v_lead.email), ''), 'Unnamed customer'), 200),
      v_lead.phone,
      v_lead.email,
      v_lead.notes
    )
    returning id into v_cid;
  end if;

  update public.leads set status = 'converted' where id = p_lead_id and business_id = v_bid;

  return v_cid;
end;
$$;

revoke all on function public.convert_lead_to_customer(uuid) from public, anon;
grant execute on function public.convert_lead_to_customer(uuid) to authenticated;
