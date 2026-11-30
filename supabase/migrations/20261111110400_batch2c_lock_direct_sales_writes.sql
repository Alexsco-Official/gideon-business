-- Batch 2, step 2C lock (applied 2026-11-11)
-- After this, sales and sale items can only be created or changed through record_sale.
-- Deletes are unchanged (owner and admin only).

drop policy if exists sales_insert on public.sales;
drop policy if exists sales_update on public.sales;
drop policy if exists sale_items_insert on public.sale_items;
drop policy if exists sale_items_update on public.sale_items;
