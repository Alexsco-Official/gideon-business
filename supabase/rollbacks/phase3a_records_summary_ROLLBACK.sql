-- ROLLBACK for Phase 3A. The Records page and Dashboard call this function,
-- so restore the previous app files first or they will show an error.
drop function if exists public.records_summary(timestamptz, timestamptz);
