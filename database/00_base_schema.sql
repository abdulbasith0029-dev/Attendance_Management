-- =====================================================================
-- Smart College Attendance - BASE SCHEMA (structure only, contains NO records)
-- =====================================================================
-- Run the four files in THIS ORDER (the numbers are the order):
--   00_base_schema.sql -> 01_academic_years_and_rules.sql -> 02_attendance_audit.sql -> 03_correction_reason.sql
-- Do not run this on a database that already has these tables (it will not overwrite them).
-- Row Level Security is enabled on every table. No policies are created, so the public
-- Supabase API cannot read or change these tables. The application connects directly to
-- the database with its own credentials, which are not affected by RLS.
-- =====================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.departments (
  id bigserial PRIMARY KEY,
  name varchar NOT NULL,
  created_at timestamptz,
  CONSTRAINT departments_name_key UNIQUE (name)
);

CREATE TABLE IF NOT EXISTS public.app_users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email varchar,
  password_hash text NOT NULL,
  role varchar NOT NULL,
  created_at timestamptz,
  CONSTRAINT app_users_email_key UNIQUE (email),
  CONSTRAINT app_users_role_check CHECK (role IN ('admin', 'teacher', 'student'))
);

CREATE TABLE IF NOT EXISTS public.students (
  id bigserial PRIMARY KEY,
  user_id uuid,
  department_id bigint,
  year integer,
  created_at timestamptz,
  date_of_birth date,
  academic_year varchar,
  register_number varchar NOT NULL,
  full_name varchar NOT NULL,
  section varchar,
  CONSTRAINT students_register_number_key UNIQUE (register_number),
  CONSTRAINT students_user_id_key UNIQUE (user_id),
  CONSTRAINT students_year_check CHECK (year >= 1 AND year <= 6),
  CONSTRAINT students_department_id_fkey FOREIGN KEY (department_id) REFERENCES public.departments (id),
  CONSTRAINT students_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.app_users (id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS public.subjects (
  id bigserial PRIMARY KEY,
  department_id bigint,
  subject_code varchar NOT NULL,
  subject_name varchar NOT NULL,
  CONSTRAINT subjects_subject_code_key UNIQUE (subject_code),
  CONSTRAINT subjects_department_id_fkey FOREIGN KEY (department_id) REFERENCES public.departments (id)
);

CREATE TABLE IF NOT EXISTS public.class_sections (
  id bigserial PRIMARY KEY,
  department_id bigint,
  year integer NOT NULL,
  section varchar NOT NULL,
  CONSTRAINT class_sections_department_year_section_key UNIQUE (department_id, year, section),
  CONSTRAINT class_sections_year_check CHECK (year >= 1 AND year <= 6)
);

CREATE TABLE IF NOT EXISTS public.teachers (
  id bigserial PRIMARY KEY,
  user_id uuid,
  department_id bigint,
  employee_id varchar NOT NULL,
  full_name varchar NOT NULL,
  created_at timestamptz,
  CONSTRAINT teachers_employee_id_key UNIQUE (employee_id),
  CONSTRAINT teachers_user_id_key UNIQUE (user_id),
  CONSTRAINT teachers_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.app_users (id),
  CONSTRAINT teachers_department_id_fkey FOREIGN KEY (department_id) REFERENCES public.departments (id)
);

CREATE TABLE IF NOT EXISTS public.teacher_assignments (
  id bigserial PRIMARY KEY,
  teacher_id bigint,
  subject_id bigint,
  class_id bigint,
  CONSTRAINT teacher_assignments_unique_key UNIQUE (teacher_id, subject_id, class_id),
  CONSTRAINT teacher_assignments_teacher_id_fkey FOREIGN KEY (teacher_id) REFERENCES public.teachers (id) ON DELETE CASCADE,
  CONSTRAINT teacher_assignments_subject_id_fkey FOREIGN KEY (subject_id) REFERENCES public.subjects (id) ON DELETE CASCADE,
  CONSTRAINT teacher_assignments_class_id_fkey FOREIGN KEY (class_id) REFERENCES public.class_sections (id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS public.attendance_sessions (
  id bigserial PRIMARY KEY,
  class_id bigint,
  subject_id bigint,
  teacher_id bigint,
  attendance_date date NOT NULL,
  created_at timestamptz,
  CONSTRAINT attendance_sessions_class_subject_date_key UNIQUE (class_id, subject_id, attendance_date),
  CONSTRAINT attendance_sessions_class_id_fkey FOREIGN KEY (class_id) REFERENCES public.class_sections (id),
  CONSTRAINT attendance_sessions_subject_id_fkey FOREIGN KEY (subject_id) REFERENCES public.subjects (id),
  CONSTRAINT attendance_sessions_teacher_id_fkey FOREIGN KEY (teacher_id) REFERENCES public.teachers (id)
);

CREATE TABLE IF NOT EXISTS public.attendance_records (
  id bigserial PRIMARY KEY,
  session_id bigint,
  student_id bigint,
  created_at timestamptz,
  status varchar NOT NULL,
  CONSTRAINT attendance_records_session_student_key UNIQUE (session_id, student_id),
  CONSTRAINT attendance_records_status_check CHECK (status IN ('present', 'absent')),
  CONSTRAINT attendance_records_session_id_fkey FOREIGN KEY (session_id) REFERENCES public.attendance_sessions (id) ON DELETE CASCADE,
  CONSTRAINT attendance_records_student_id_fkey FOREIGN KEY (student_id) REFERENCES public.students (id)
);

-- Academic years: needed from the start (students, reports and dashboards refer to them)
CREATE TABLE IF NOT EXISTS public.academic_years (
  id bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  name varchar(50) NOT NULL,
  start_date date,
  end_date date,
  is_current boolean NOT NULL DEFAULT false,
  created_at timestamptz DEFAULT now(),
  CONSTRAINT academic_years_name_key UNIQUE (name),
  CONSTRAINT academic_years_dates_check CHECK (end_date IS NULL OR start_date IS NULL OR end_date > start_date)
);

-- Only one academic year can be current at a time (database-level guarantee)
CREATE UNIQUE INDEX IF NOT EXISTS academic_years_one_current
  ON public.academic_years (is_current) WHERE is_current;

-- Row Level Security: enabled on every table, with no public policies
ALTER TABLE public.departments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.students ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subjects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.class_sections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.teachers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.teacher_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendance_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendance_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.academic_years ENABLE ROW LEVEL SECURITY;

COMMIT;
