-- Batch 2, step 2D: a row may only point at rows from the same business (applied 2026-11-11)

create or replace function public.enforce_same_business()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  ref_col text := tg_argv[0];
  ref_table text := tg_argv[1];
  ref_id uuid := (to_jsonb(new) ->> tg_argv[0])::uuid;
  parent_business uuid;
begin
  if ref_id is null then
    return new;
  end if;
  execute format('select business_id from public.%I where id = $1', ref_table)
    into parent_business using ref_id;
  if parent_business is distinct from new.business_id then
    raise exception '% must belong to the same business', ref_col using errcode = '42501';
  end if;
  return new;
end;
$$;

create or replace function public.enforce_sale_item_business()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  sale_business uuid;
  product_business uuid;
begin
  if new.product_id is null then
    return new;
  end if;
  select business_id into sale_business from public.sales where id = new.sale_id;
  select business_id into product_business from public.products where id = new.product_id;
  if sale_business is null or product_business is distinct from sale_business then
    raise exception 'product_id must belong to the same business' using errcode = '42501';
  end if;
  return new;
end;
$$;

revoke all on function public.enforce_same_business() from public, anon, authenticated;
revoke all on function public.enforce_sale_item_business() from public, anon, authenticated;

create trigger conversations_lead_same_business
  before insert or update of lead_id, business_id on public.conversations
  for each row execute function public.enforce_same_business('lead_id', 'leads');

create trigger debts_lead_same_business
  before insert or update of lead_id, business_id on public.debts
  for each row execute function public.enforce_same_business('lead_id', 'leads');

create trigger sales_lead_same_business
  before insert or update of lead_id, business_id on public.sales
  for each row execute function public.enforce_same_business('lead_id', 'leads');

create trigger inventory_movements_product_same_business
  before insert or update of product_id, business_id on public.inventory_movements
  for each row execute function public.enforce_same_business('product_id', 'products');

create trigger transactions_expense_same_business
  before insert or update of expense_id, business_id on public.transactions
  for each row execute function public.enforce_same_business('expense_id', 'expenses');

create trigger transactions_sale_same_business
  before insert or update of sale_id, business_id on public.transactions
  for each row execute function public.enforce_same_business('sale_id', 'sales');

create trigger agent_logs_conversation_same_business
  before insert or update of conversation_id, business_id on public.agent_logs
  for each row execute function public.enforce_same_business('conversation_id', 'conversations');

create trigger sale_items_product_same_business
  before insert or update of product_id, sale_id on public.sale_items
  for each row execute function public.enforce_sale_item_business();
