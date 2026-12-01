-- Phase 4B: record_sale accepts a customer (Gideon Business)
-- Adds an optional p_customer_id. The customer must belong to the caller's business.
-- If no name is typed, the customer's name is copied into sales.customer_name.
-- Everything else in record_sale is unchanged. Old calls without a customer still work.

drop function if exists public.record_sale(jsonb, text, timestamptz, text, numeric, uuid);

create or replace function public.record_sale(
  p_items jsonb,
  p_customer_name text default null,
  p_sale_date timestamptz default null,
  p_notes text default null,
  p_discount numeric default 0,
  p_lead_id uuid default null,
  p_customer_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := (select auth.uid());
  v_bid uuid;
  v_role text;
  v_item jsonb;
  v_desc text;
  v_qty numeric;
  v_price numeric;
  v_pid uuid;
  v_subtotal numeric := 0;
  v_discount numeric;
  v_total numeric;
  v_date timestamptz := coalesce(p_sale_date, now());
  v_customer text := nullif(btrim(coalesce(p_customer_name, '')), '');
  v_notes text := nullif(btrim(coalesce(p_notes, '')), '');
  v_sale_id uuid;
  v_prod public.products%rowtype;
  v_cust public.customers%rowtype;
begin
  if v_uid is null then
    raise exception 'Please sign in again.' using errcode = '28000';
  end if;

  select p.business_id, p.role into v_bid, v_role
  from public.profiles p where p.id = v_uid;

  if v_bid is null then
    raise exception 'No business was found for this account.' using errcode = '42501';
  end if;

  if v_role is null or not (v_role = any (array['owner','admin','manager','accountant','staff'])) then
    raise exception 'Your role cannot record sales.' using errcode = '42501';
  end if;

  if v_customer is not null and length(v_customer) > 200 then
    raise exception 'Customer name is too long.';
  end if;
  if v_notes is not null and length(v_notes) > 2000 then
    raise exception 'Notes are too long.';
  end if;

  if p_customer_id is not null then
    select * into v_cust from public.customers where id = p_customer_id and business_id = v_bid;
    if not found then
      raise exception 'That customer could not be found.';
    end if;
    if v_customer is null then
      v_customer := left(v_cust.name, 200);
    end if;
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Add at least one item to the sale.';
  end if;
  if jsonb_array_length(p_items) > 100 then
    raise exception 'A sale can have at most 100 items.';
  end if;

  -- First pass: check every item and work out the subtotal
  for v_item in select value from jsonb_array_elements(p_items) loop
    if jsonb_typeof(v_item) <> 'object' then
      raise exception 'Each item must have a description, quantity and price.';
    end if;
    v_desc := btrim(coalesce(v_item ->> 'description', ''));
    if v_desc = '' or length(v_desc) > 500 then
      raise exception 'Each item needs a description of up to 500 characters.';
    end if;
    if coalesce(jsonb_typeof(v_item -> 'quantity'), '') <> 'number'
       or coalesce(jsonb_typeof(v_item -> 'unit_price'), '') <> 'number' then
      raise exception 'Each item needs a numeric quantity and price.';
    end if;
    v_qty := round((v_item ->> 'quantity')::numeric, 3);
    v_price := round((v_item ->> 'unit_price')::numeric, 2);
    if v_qty <= 0 or v_qty > 1000000 then
      raise exception 'Quantity must be greater than zero.';
    end if;
    if v_price < 0 or v_price > 1000000000000 then
      raise exception 'Enter a valid selling price.';
    end if;
    begin
      v_pid := nullif(v_item ->> 'product_id', '')::uuid;
    exception when invalid_text_representation then
      raise exception 'One of the products is not valid.';
    end;
    v_subtotal := v_subtotal + round(v_qty * v_price, 2);
  end loop;

  v_discount := round(coalesce(p_discount, 0), 2);
  if v_discount < 0 or v_discount > v_subtotal then
    raise exception 'The discount cannot be negative or larger than the sale.';
  end if;
  v_total := v_subtotal - v_discount;

  insert into public.sales (business_id, lead_id, customer_id, customer_name, status, sale_date, subtotal, discount, total, notes)
  values (v_bid, p_lead_id, p_customer_id, v_customer, 'completed', v_date, v_subtotal, v_discount, v_total, v_notes)
  returning id into v_sale_id;

  -- Second pass: save items and stock movements
  for v_item in select value from jsonb_array_elements(p_items) loop
    v_desc := btrim(v_item ->> 'description');
    v_qty := round((v_item ->> 'quantity')::numeric, 3);
    v_price := round((v_item ->> 'unit_price')::numeric, 2);
    v_pid := nullif(v_item ->> 'product_id', '')::uuid;

    if v_pid is not null then
      select * into v_prod from public.products where id = v_pid and business_id = v_bid;
      if not found then
        raise exception 'One of the products could not be found.';
      end if;
    end if;

    insert into public.sale_items (sale_id, product_id, description, quantity, unit_price, line_total)
    values (v_sale_id, v_pid, v_desc, v_qty, v_price, round(v_qty * v_price, 2));

    if v_pid is not null and v_prod.track_inventory and v_prod.item_type = 'product' then
      if not (v_role = any (array['owner','admin','manager','staff'])) then
        raise exception 'Your role cannot change stock. Ask the owner or a manager to record this sale.'
          using errcode = '42501';
      end if;
      insert into public.inventory_movements (business_id, product_id, movement_type, quantity, unit_cost, movement_date, reference)
      values (v_bid, v_pid, 'sale', v_qty, v_prod.cost_price, v_date, 'sale:' || v_sale_id::text);
    end if;
  end loop;

  return v_sale_id;
end;
$$;

revoke all on function public.record_sale(jsonb, text, timestamptz, text, numeric, uuid, uuid) from public, anon;
grant execute on function public.record_sale(jsonb, text, timestamptz, text, numeric, uuid, uuid) to authenticated;
