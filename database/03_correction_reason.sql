-- =====================================================================
-- Smart College Attendance - Migration for Phase 11 (admin corrections)
-- =====================================================================
-- RUN ORDER: 4th file (after 02_attendance_audit.sql).
-- HOW TO RUN: Supabase Dashboard > SQL Editor > paste this whole file > Run.
-- Safe to run more than once. Adds ONE optional column. No data is changed or deleted.
-- =====================================================================

BEGIN;

-- Dependency check: the audit table must exist (created by 02_attendance_audit.sql)
DO $$
BEGIN
  IF to_regclass('public.attendance_audit') IS NULL THEN
    RAISE EXCEPTION 'STOP: attendance_audit is missing. Run 02_attendance_audit.sql first. Nothing was changed.';
  END IF;
END $$;

-- The reason an administrator gave for a correction (optional for teacher edits)
ALTER TABLE public.attendance_audit
  ADD COLUMN IF NOT EXISTS reason varchar(200);

COMMIT;

-- Verification (read-only): the new column should appear in this list
-- SELECT column_name, data_type FROM information_schema.columns
-- WHERE table_schema = 'public' AND table_name = 'attendance_audit' ORDER BY ordinal_position;
