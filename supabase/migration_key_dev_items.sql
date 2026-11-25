-- =============================================================================
-- Migration: Key Development Items & Next Actions (JIFFY POS PROJECT)
-- Idempotent SQL script — Safe to run multiple times in Supabase SQL Editor
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.key_dev_items (
  id TEXT PRIMARY KEY,
  item_no INTEGER NOT NULL DEFAULT 1,
  step_order INTEGER NOT NULL DEFAULT 1,
  app TEXT NOT NULL DEFAULT 'POS',
  function_name TEXT NOT NULL,
  app_source TEXT NOT NULL DEFAULT 'NEW',
  next_action TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Not Started',
  target_date TEXT NOT NULL DEFAULT 'TBD',
  pic TEXT NOT NULL DEFAULT '',
  remark TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_key_dev_items_no_step
  ON public.key_dev_items (item_no ASC, step_order ASC);

ALTER TABLE public.key_dev_items ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'key_dev_items'
      AND policyname = 'Allow public full access on key_dev_items'
  ) THEN
    CREATE POLICY "Allow public full access on key_dev_items"
      ON public.key_dev_items
      FOR ALL
      USING (true)
      WITH CHECK (true);
  END IF;
END
$$;
