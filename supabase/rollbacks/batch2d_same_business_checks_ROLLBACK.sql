-- ROLLBACK for batch 2, step 2D: removes the same-business triggers and their functions

drop trigger if exists conversations_lead_same_business on public.conversations;
drop trigger if exists debts_lead_same_business on public.debts;
drop trigger if exists sales_lead_same_business on public.sales;
drop trigger if exists inventory_movements_product_same_business on public.inventory_movements;
drop trigger if exists transactions_expense_same_business on public.transactions;
drop trigger if exists transactions_sale_same_business on public.transactions;
drop trigger if exists agent_logs_conversation_same_business on public.agent_logs;
drop trigger if exists sale_items_product_same_business on public.sale_items;

drop function if exists public.enforce_same_business();
drop function if exists public.enforce_sale_item_business();
