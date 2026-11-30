-- ROLLBACK for batch 2, step 2C. The old Records page must be restored first,
-- or it will keep calling a function that no longer exists.
drop function if exists public.record_sale(jsonb, text, timestamptz, text, numeric, uuid);
