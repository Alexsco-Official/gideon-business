-- Batch 2, step 2A: role-based access in the database (Gideon Business)
-- Adds roles manager, accountant and viewer. Policies now check the caller's role.
-- All current users are owners, so existing behaviour does not change.

-- 1. More roles allowed on profiles
alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check
  check (role = any (array['owner','admin','manager','staff','agent','accountant','viewer']));

-- 2. Helper functions (run as the caller, so RLS still applies)
create or replace function public.current_business_role(p_business_id uuid)
returns text
language sql
stable
set search_path = public
as $$
  select p.role from public.profiles p
  where p.id = (select auth.uid()) and p.business_id = p_business_id;
$$;

create or replace function public.has_business_role(p_business_id uuid, p_roles text[])
returns boolean
language sql
stable
set search_path = public
as $$
  select coalesce(public.current_business_role(p_business_id) = any(p_roles), false);
$$;

revoke all on function public.current_business_role(uuid) from public, anon;
revoke all on function public.has_business_role(uuid, text[]) from public, anon;
grant execute on function public.current_business_role(uuid) to authenticated;
grant execute on function public.has_business_role(uuid, text[]) to authenticated;


-- expenses
drop policy if exists "business members can select expenses" on public.expenses;
drop policy if exists "business members can insert expenses" on public.expenses;
drop policy if exists "business members can update expenses" on public.expenses;
drop policy if exists "business members can delete expenses" on public.expenses;
create policy expenses_select on public.expenses for select to authenticated
  using (public.has_business_role(business_id, array['owner','admin','manager','accountant','viewer']));
create policy expenses_insert on public.expenses for insert to authenticated
  with check (public.has_business_role(business_id, array['owner','admin','manager','accountant']));
create policy expenses_update on public.expenses for update to authenticated
  using (public.has_business_role(business_id, array['owner','admin','manager','accountant']))
  with check (public.has_business_role(business_id, array['owner','admin','manager','accountant']));
create policy expenses_delete on public.expenses for delete to authenticated
  using (public.has_business_role(business_id, array['owner','admin']));

-- transactions
drop policy if exists "business members can select transactions" on public.transactions;
drop policy if exists "business members can insert transactions" on public.transactions;
drop policy if exists "business members can update transactions" on public.transactions;
drop policy if exists "business members can delete transactions" on public.transactions;
create policy transactions_select on public.transactions for select to authenticated
  using (public.has_business_role(business_id, array['owner','admin','manager','accountant','viewer']));
create policy transactions_insert on public.transactions for insert to authenticated
  with check (public.has_business_role(business_id, array['owner','admin','manager','accountant']));
create policy transactions_update on public.transactions for update to authenticated
  using (public.has_business_role(business_id, array['owner','admin','manager','accountant']))
  with check (public.has_business_role(business_id, array['owner','admin','manager','accountant']));
create policy transactions_delete on public.transactions for delete to authenticated
  using (public.has_business_role(business_id, array['owner','admin']));

-- debts
drop policy if exists "business members can select debts" on public.debts;
drop policy if exists "business members can insert debts" on public.debts;
drop policy if exists "business members can update debts" on public.debts;
drop policy if exists "business members can delete debts" on public.debts;
create policy debts_select on public.debts for select to authenticated
  using (public.has_business_role(business_id, array['owner','admin','manager','accountant','viewer']));
create policy debts_insert on public.debts for insert to authenticated
  with check (public.has_business_role(business_id, array['owner','admin','manager','accountant']));
create policy debts_update on public.debts for update to authenticated
  using (public.has_business_role(business_id, array['owner','admin','manager','accountant']))
  with check (public.has_business_role(business_id, array['owner','admin','manager','accountant']));
create policy debts_delete on public.debts for delete to authenticated
  using (public.has_business_role(business_id, array['owner','admin']));

-- business_reports
drop policy if exists "business members can select reports" on public.business_reports;
drop policy if exists "business members can insert reports" on public.business_reports;
drop policy if exists "business members can update reports" on public.business_reports;
drop policy if exists "business members can delete reports" on public.business_reports;
create policy business_reports_select on public.business_reports for select to authenticated
  using (public.has_business_role(business_id, array['owner','admin','manager','accountant','viewer']));
create policy business_reports_insert on public.business_reports for insert to authenticated
  with check (public.has_business_role(business_id, array['owner','admin','manager','accountant']));
create policy business_reports_update on public.business_reports for update to authenticated
  using (public.has_business_role(business_id, array['owner','admin','manager','accountant']))
  with check (public.has_business_role(business_id, array['owner','admin','manager','accountant']));
create policy business_reports_delete on public.business_reports for delete to authenticated
  using (public.has_business_role(business_id, array['owner','admin']));

-- sales
drop policy if exists "business members can select sales" on public.sales;
drop policy if exists "business members can insert sales" on public.sales;
drop policy if exists "business members can update sales" on public.sales;
drop policy if exists "business members can delete sales" on public.sales;
create policy sales_select on public.sales for select to authenticated
  using (public.has_business_role(business_id, array['owner','admin','manager','accountant','viewer','staff']));
create policy sales_insert on public.sales for insert to authenticated
  with check (public.has_business_role(business_id, array['owner','admin','manager','accountant','staff']));
create policy sales_update on public.sales for update to authenticated
  using (public.has_business_role(business_id, array['owner','admin','manager','accountant','staff']))
  with check (public.has_business_role(business_id, array['owner','admin','manager','accountant','staff']));
create policy sales_delete on public.sales for delete to authenticated
  using (public.has_business_role(business_id, array['owner','admin']));

-- products
drop policy if exists "business members can select products" on public.products;
drop policy if exists "business members can insert products" on public.products;
drop policy if exists "business members can update products" on public.products;
drop policy if exists "business members can delete products" on public.products;
create policy products_select on public.products for select to authenticated
  using (public.is_business_member(business_id));
create policy products_insert on public.products for insert to authenticated
  with check (public.has_business_role(business_id, array['owner','admin','manager','staff']));
create policy products_update on public.products for update to authenticated
  using (public.has_business_role(business_id, array['owner','admin','manager','staff']))
  with check (public.has_business_role(business_id, array['owner','admin','manager','staff']));
create policy products_delete on public.products for delete to authenticated
  using (public.has_business_role(business_id, array['owner','admin']));

-- inventory_movements
drop policy if exists "business members can select inventory movements" on public.inventory_movements;
drop policy if exists "business members can insert inventory movements" on public.inventory_movements;
drop policy if exists "business members can update inventory movements" on public.inventory_movements;
drop policy if exists "business members can delete inventory movements" on public.inventory_movements;
create policy inventory_movements_select on public.inventory_movements for select to authenticated
  using (public.is_business_member(business_id));
create policy inventory_movements_insert on public.inventory_movements for insert to authenticated
  with check (public.has_business_role(business_id, array['owner','admin','manager','staff']));
create policy inventory_movements_update on public.inventory_movements for update to authenticated
  using (public.has_business_role(business_id, array['owner','admin','manager','staff']))
  with check (public.has_business_role(business_id, array['owner','admin','manager','staff']));
create policy inventory_movements_delete on public.inventory_movements for delete to authenticated
  using (public.has_business_role(business_id, array['owner','admin']));

-- leads
drop policy if exists "leads_all" on public.leads;
create policy leads_select on public.leads for select to authenticated
  using (public.is_business_member(business_id));
create policy leads_insert on public.leads for insert to authenticated
  with check (public.has_business_role(business_id, array['owner','admin','manager','staff','agent','accountant']));
create policy leads_update on public.leads for update to authenticated
  using (public.has_business_role(business_id, array['owner','admin','manager','staff','agent','accountant']))
  with check (public.has_business_role(business_id, array['owner','admin','manager','staff','agent','accountant']));
create policy leads_delete on public.leads for delete to authenticated
  using (public.has_business_role(business_id, array['owner','admin','manager']));

-- conversations
drop policy if exists "conversations_all" on public.conversations;
create policy conversations_select on public.conversations for select to authenticated
  using (public.is_business_member(business_id));
create policy conversations_insert on public.conversations for insert to authenticated
  with check (public.has_business_role(business_id, array['owner','admin','manager','staff','agent','accountant']));
create policy conversations_update on public.conversations for update to authenticated
  using (public.has_business_role(business_id, array['owner','admin','manager','staff','agent','accountant']))
  with check (public.has_business_role(business_id, array['owner','admin','manager','staff','agent','accountant']));
create policy conversations_delete on public.conversations for delete to authenticated
  using (public.has_business_role(business_id, array['owner','admin','manager']));

-- knowledge_items
drop policy if exists "knowledge_all" on public.knowledge_items;
create policy knowledge_items_select on public.knowledge_items for select to authenticated
  using (public.is_business_member(business_id));
create policy knowledge_items_insert on public.knowledge_items for insert to authenticated
  with check (public.has_business_role(business_id, array['owner','admin','manager','staff','agent','accountant']));
create policy knowledge_items_update on public.knowledge_items for update to authenticated
  using (public.has_business_role(business_id, array['owner','admin','manager','staff','agent','accountant']))
  with check (public.has_business_role(business_id, array['owner','admin','manager','staff','agent','accountant']));
create policy knowledge_items_delete on public.knowledge_items for delete to authenticated
  using (public.has_business_role(business_id, array['owner','admin','manager']));

-- sale_items (access follows the parent sale)
drop policy if exists "business members can select sale items" on public.sale_items;
drop policy if exists "business members can insert sale items" on public.sale_items;
drop policy if exists "business members can update sale items" on public.sale_items;
drop policy if exists "business members can delete sale items" on public.sale_items;
create policy sale_items_select on public.sale_items for select to authenticated
  using (exists (select 1 from public.sales s where s.id = sale_items.sale_id and public.has_business_role(s.business_id, array['owner','admin','manager','accountant','viewer','staff'])));
create policy sale_items_insert on public.sale_items for insert to authenticated
  with check (exists (select 1 from public.sales s where s.id = sale_items.sale_id and public.has_business_role(s.business_id, array['owner','admin','manager','accountant','staff'])));
create policy sale_items_update on public.sale_items for update to authenticated
  using (exists (select 1 from public.sales s where s.id = sale_items.sale_id and public.has_business_role(s.business_id, array['owner','admin','manager','accountant','staff'])))
  with check (exists (select 1 from public.sales s where s.id = sale_items.sale_id and public.has_business_role(s.business_id, array['owner','admin','manager','accountant','staff'])));
create policy sale_items_delete on public.sale_items for delete to authenticated
  using (exists (select 1 from public.sales s where s.id = sale_items.sale_id and public.has_business_role(s.business_id, array['owner','admin'])));

-- businesses: only owner and admin can edit settings
drop policy if exists businesses_update on public.businesses;
create policy businesses_update on public.businesses for update to authenticated
  using (public.has_business_role(id, array['owner','admin']))
  with check (public.has_business_role(id, array['owner','admin']));

-- messages: viewers cannot add messages
drop policy if exists messages_insert on public.messages;
create policy messages_insert on public.messages for insert to authenticated
  with check (role = 'user' and exists (select 1 from public.conversations c where c.id = messages.conversation_id and public.has_business_role(c.business_id, array['owner','admin','manager','staff','agent','accountant'])));
