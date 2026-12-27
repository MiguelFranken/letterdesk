DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'letterdesk_runtime') THEN
    GRANT DELETE ON channels TO letterdesk_runtime;
  END IF;
END $$;
