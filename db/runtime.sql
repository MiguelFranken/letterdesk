-- Run as the migration owner. Runtime must never own tables or bypass RLS.
GRANT USAGE ON SCHEMA public TO letterdesk_runtime;
GRANT SELECT ON membership,tenants TO letterdesk_runtime;
GRANT SELECT,INSERT,UPDATE,DELETE ON auth_session,auth_rate_limit,auth_verification TO letterdesk_runtime;
GRANT SELECT ON auth_user,auth_account TO letterdesk_runtime;
GRANT UPDATE(password,updated_at) ON auth_account TO letterdesk_runtime;
GRANT SELECT,INSERT ON workspace_notes TO letterdesk_runtime;
GRANT SELECT,INSERT,UPDATE ON workspace_messages,connectors TO letterdesk_runtime;
GRANT SELECT,INSERT,UPDATE,DELETE ON workspace_settlements TO letterdesk_runtime;
