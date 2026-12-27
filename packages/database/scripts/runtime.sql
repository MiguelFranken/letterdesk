-- Run as the migration owner. Runtime must never own tables or bypass RLS.
GRANT USAGE ON SCHEMA public TO letterdesk_runtime;
GRANT SELECT ON membership,tenants TO letterdesk_runtime;
GRANT SELECT,INSERT,UPDATE,DELETE ON auth_session,auth_rate_limit,auth_verification TO letterdesk_runtime;
GRANT SELECT ON auth_user,auth_account TO letterdesk_runtime;
GRANT UPDATE(password,updated_at) ON auth_account TO letterdesk_runtime;
GRANT SELECT,INSERT ON workspace_notes TO letterdesk_runtime;
GRANT SELECT,INSERT,UPDATE ON workspace_messages TO letterdesk_runtime;
GRANT SELECT,INSERT,UPDATE,DELETE ON channels TO letterdesk_runtime;
GRANT SELECT,INSERT,UPDATE,DELETE ON workspace_settlements TO letterdesk_runtime;
GRANT INSERT ON auth_user,auth_account,tenants TO letterdesk_runtime;
GRANT INSERT,DELETE,UPDATE(team_id) ON membership TO letterdesk_runtime;
GRANT SELECT,INSERT,DELETE,UPDATE(name) ON teams TO letterdesk_runtime;
GRANT SELECT,INSERT,DELETE ON team_invites TO letterdesk_runtime;
GRANT UPDATE(email_verified,updated_at) ON auth_user TO letterdesk_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON agent_profiles, mcp_connectors TO letterdesk_runtime;
GRANT INSERT ON connector_audit TO letterdesk_runtime;
GRANT SELECT, INSERT, UPDATE ON draft_settings, draft_runs TO letterdesk_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON reply_drafts TO letterdesk_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON api_keys TO letterdesk_runtime;
GRANT SELECT, INSERT ON api_receipts, api_events TO letterdesk_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON "oauthClient", "oauthResource", "oauthClientResource", "oauthRefreshToken", "oauthAccessToken", "oauthConsent", "oauthClientAssertion" TO letterdesk_runtime;

-- The production build can verify the ledger without migration credentials.
GRANT USAGE ON SCHEMA drizzle TO letterdesk_runtime;
GRANT SELECT (created_at, hash) ON drizzle.__drizzle_migrations TO letterdesk_runtime;
GRANT SELECT, INSERT, UPDATE ON decision_policies, decision_jobs, thread_decisions TO letterdesk_runtime;
GRANT SELECT, INSERT ON decision_history TO letterdesk_runtime;
GRANT SELECT, INSERT, DELETE ON instagram_routes TO letterdesk_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON instagram_profiles TO letterdesk_runtime;
GRANT SELECT, INSERT, UPDATE ON inbox_versions TO letterdesk_runtime;
