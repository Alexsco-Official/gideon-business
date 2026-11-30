-- Restores direct sale writes (the rules that existed after step 2A).
create policy sales_insert on public.sales for insert to authenticated
  with check (public.has_business_role(business_id, array['owner','admin','manager','accountant','staff']));
create policy sales_update on public.sales for update to authenticated
  using (public.has_business_role(business_id, array['owner','admin','manager','accountant','staff']))
  with check (public.has_business_role(business_id, array['owner','admin','manager','accountant','staff']));
create policy sale_items_insert on public.sale_items for insert to authenticated
  with check (exists (select 1 from public.sales s where s.id = sale_items.sale_id and public.has_business_role(s.business_id, array['owner','admin','manager','accountant','staff'])));
create policy sale_items_update on public.sale_items for update to authenticated
  using (exists (select 1 from public.sales s where s.id = sale_items.sale_id and public.has_business_role(s.business_id, array['owner','admin','manager','accountant','staff'])))
  with check (exists (select 1 from public.sales s where s.id = sale_items.sale_id and public.has_business_role(s.business_id, array['owner','admin','manager','accountant','staff'])));
