-- Rollback for Phase 4A. Safe only before real customer or supplier data is entered.
-- Dropping the tables deletes their rows. Take a backup first if any exist.
drop function if exists public.convert_lead_to_customer(uuid);
drop trigger if exists sales_customer_same_business on public.sales;
drop index if exists public.sales_customer_idx;
alter table public.sales drop column if exists customer_id;
drop table if exists public.customers;
drop table if exists public.suppliers;
