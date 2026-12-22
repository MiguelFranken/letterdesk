-- Run after promotion once the old inbox has drained. Never drop tables here.
DROP VIEW IF EXISTS public.automation_runs, public.automations;
