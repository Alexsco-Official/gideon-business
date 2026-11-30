-- ROLLBACK for batch 2, step 2B. WARNING: dropping audit_log deletes the recorded history.

drop trigger if exists sales_audit on public.sales;
drop trigger if exists sale_items_audit on public.sale_items;
drop trigger if exists expenses_audit on public.expenses;
drop trigger if exists transactions_audit on public.transactions;
drop trigger if exists debts_audit on public.debts;
drop trigger if exists products_audit on public.products;
drop trigger if exists inventory_movements_audit on public.inventory_movements;
drop trigger if exists businesses_audit on public.businesses;
drop trigger if exists profiles_audit on public.profiles;
drop function if exists public.log_audit();
drop table if exists public.audit_log;

-- restore the old agent_logs insert rule
create policy logs_insert on public.agent_logs for insert to authenticated
  with check (public.is_business_member(business_id));
