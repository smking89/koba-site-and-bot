-- A 30-day trial is once per Discord owner as well as once per server, so a new server cannot start a second trial.
ALTER TABLE plan_trials ADD COLUMN owner_id TEXT;
