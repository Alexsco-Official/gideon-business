-- Phase 3A: honest totals for the Records page, calculated by the database.
-- Runs as the signed-in user, so the existing role rules decide what they can see.
-- A sale counts when it is confirmed or completed (drafts and cancelled sales do not).
-- Applied 2026-11-23.

create or replace function public.records_summary(
  p_from timestamptz default null,
  p_to timestamptz default null
)
returns jsonb
language plpgsql
stable
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := (select auth.uid());
  v_bid uuid;
  v_role text;
  v_finance boolean;
  v_sales boolean;
  v_sales_total numeric;
  v_sales_count bigint;
  v_exp_total numeric;
  v_exp_count bigint;
  v_in numeric;
  v_out numeric;
begin
  if v_uid is null then
    raise exception 'Please sign in again.' using errcode = '28000';
  end if;

  select p.business_id, p.role into v_bid, v_role
  from public.profiles p where p.id = v_uid;

  if v_bid is null then
    raise exception 'No business was found for this account.' using errcode = '42501';
  end if;

  v_finance := v_role = any (array['owner','admin','manager','accountant','viewer']);
  v_sales := v_finance or v_role = 'staff';

  if v_sales then
    select coalesce(sum(s.total), 0), count(*)
      into v_sales_total, v_sales_count
    from public.sales s
    where s.business_id = v_bid
      and s.status in ('confirmed', 'completed')
      and (p_from is null or s.sale_date >= p_from)
      and (p_to is null or s.sale_date < p_to);
  end if;

  if v_finance then
    select coalesce(sum(e.amount), 0), count(*)
      into v_exp_total, v_exp_count
    from public.expenses e
    where e.business_id = v_bid
      and (p_from is null or e.expense_date >= p_from)
      and (p_to is null or e.expense_date < p_to);

    select
      coalesce(sum(t.amount) filter (where t.transaction_type = 'income'), 0),
      coalesce(sum(t.amount) filter (where t.transaction_type = 'expense'), 0)
      into v_in, v_out
    from public.transactions t
    where t.business_id = v_bid
      and (p_from is null or t.transaction_date >= p_from)
      and (p_to is null or t.transaction_date < p_to);
  end if;

  return jsonb_build_object(
    'can_see_sales', v_sales,
    'can_see_finance', v_finance,
    'sales_total', v_sales_total,
    'sales_count', v_sales_count,
    'expenses_total', v_exp_total,
    'expenses_count', v_exp_count,
    'payments_in', v_in,
    'payments_out', v_out
  );
end;
$$;

revoke all on function public.records_summary(timestamptz, timestamptz) from public, anon;
grant execute on function public.records_summary(timestamptz, timestamptz) to authenticated;
