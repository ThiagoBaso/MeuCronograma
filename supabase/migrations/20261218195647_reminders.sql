ALTER TABLE public.tasks ADD COLUMN reminder_minutes integer CHECK (reminder_minutes IS NULL OR reminder_minutes IN (0,5,10,15,30,60));
ALTER TABLE public.task_series ADD COLUMN reminder_minutes integer CHECK (reminder_minutes IS NULL OR reminder_minutes IN (0,5,10,15,30,60));
