-- NaicGo Supabase Security Hardening
-- Run this in the Supabase SQL Editor immediately AFTER running `npm run db:init --prefix server`.
--
-- Required manual Supabase Dashboard steps:
--   1. Project Settings -> Data API -> Disable Data API (or remove `public` from Exposed Schemas),
--      because NaicGo connects exclusively from the Express backend over `pg`, never via PostgREST.
--   2. Storage -> New bucket -> Name: `complaint-evidence` -> Public bucket: OFF (Private).
--      With RLS enabled on `storage.objects` (Supabase default) and no public policies, only the
--      backend using the `sb_secret_...` key can upload, download, or delete evidence files.

DO $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN
    SELECT tablename
    FROM pg_tables
    WHERE schemaname = 'public'
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', r.tablename);
  END LOOP;
END $$;

REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, authenticated;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon, authenticated;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM anon, authenticated;
