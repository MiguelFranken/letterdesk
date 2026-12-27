CREATE TABLE "security_audit_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"occurred_at" timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
	"workspace_ref" uuid NOT NULL,
	"actor_kind" text NOT NULL,
	"actor_ref" text NOT NULL,
	"action" text NOT NULL,
	"target_kind" text NOT NULL,
	"target_ref" text NOT NULL,
	"outcome" text NOT NULL,
	"correlation_id" uuid NOT NULL,
	"event_key" uuid NOT NULL,
	"schema_version" integer DEFAULT 1 NOT NULL,
	"affected_count" integer,
	"reason" text,
	CONSTRAINT "security_audit_events_workspace_ref_event_key_unique" UNIQUE("workspace_ref","event_key"),
	CONSTRAINT "security_version" CHECK (schema_version = 1),
	CONSTRAINT "security_refs" CHECK (actor_ref ~ '^[0-9a-f]{64}$' AND target_ref ~ '^[0-9a-f]{64}$')
);
--> statement-breakpoint
ALTER TABLE "security_audit_events" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE INDEX "security_history_cursor" ON "security_audit_events" USING btree ("workspace_ref","occurred_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "security_correlation" ON "security_audit_events" USING btree ("workspace_ref","correlation_id");--> statement-breakpoint
CREATE POLICY "audit_boundary" ON "security_audit_events" AS PERMISSIVE FOR ALL TO public USING (workspace_ref = nullif(current_setting('app.tenant_id', true),'')::uuid);
--> statement-breakpoint
ALTER TABLE public.security_audit_events FORCE ROW LEVEL SECURITY;
-- A null CHECK result normally passes. IS TRUE makes required reasons explicit.
ALTER TABLE public.security_audit_events ADD CONSTRAINT security_details CHECK ((
  CASE
    WHEN action IN ('membership.add','membership.change','membership.remove',
                    'invite.create','invite.change','invite.remove',
                    'channel.create','channel.change','channel.remove',
                    'key.create','key.change','key.revoke',
                    'connector.create','connector.change','connector.remove',
                    'consent.grant','consent.change','consent.revoke')
      THEN actor_kind IN ('member','system') AND target_kind = split_part(action,'.',1)
        AND outcome = 'success' AND affected_count IS NULL AND reason IS NULL
    WHEN action = 'access.denied'
      THEN actor_kind = 'member' AND target_kind = 'workspace' AND outcome = 'denied'
        AND affected_count IS NULL AND reason = 'forbidden'
    WHEN action = 'scope.denied'
      THEN actor_kind IN ('api','mcp') AND target_kind = 'workspace' AND outcome = 'denied'
        AND affected_count IS NULL AND reason = 'insufficient_scope'
    WHEN action = 'erasure.denied'
      THEN actor_kind = 'member' AND target_kind = 'workspace' AND outcome = 'denied'
        AND affected_count IS NULL AND reason IN ('not_owner','reauth_required','confirmation_required')
    WHEN action = 'erasure.requested'
      THEN actor_kind = 'member' AND target_kind = 'workspace' AND outcome = 'pending'
        AND affected_count IS NULL AND reason IS NULL
    WHEN action = 'support.requested'
      THEN actor_kind = 'support' AND target_kind = 'conversation' AND outcome = 'pending'
        AND affected_count IS NULL AND reason IS NULL
    WHEN action = 'erasure.retry'
      THEN actor_kind = 'system' AND target_kind IN ('workspace','conversation')
        AND outcome = 'pending' AND affected_count IS NULL AND reason IS NULL
    WHEN action = 'erasure.failed'
      THEN actor_kind = 'system' AND target_kind IN ('workspace','conversation')
        AND outcome = 'failure' AND affected_count IS NULL
        AND reason IN ('blob_failed','verification_failed','review_required','store_failed',
                       'subscription_failed','queue_failed')
    WHEN action = 'erasure.completed'
      THEN actor_kind = 'system' AND target_kind IN ('workspace','conversation')
        AND outcome = 'success' AND affected_count >= 0 AND reason IS NULL
    ELSE false
  END
) IS TRUE);

-- Role definitions are cluster-wide, including schema-only preview copies.
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'letterdesk_auditor') THEN
    CREATE ROLE letterdesk_auditor NOLOGIN NOINHERIT;
  END IF;
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'letterdesk_eraser') THEN
    CREATE ROLE letterdesk_eraser NOLOGIN NOINHERIT;
  END IF;
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'letterdesk_retention') THEN
    CREATE ROLE letterdesk_retention NOLOGIN NOINHERIT;
  END IF;
  IF EXISTS (
    SELECT FROM pg_roles WHERE rolname IN ('letterdesk_auditor','letterdesk_eraser','letterdesk_retention')
      AND (rolcanlogin OR rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb)
  ) THEN
    RAISE EXCEPTION 'Unsafe security routine owner';
  END IF;
END $$;
GRANT letterdesk_auditor, letterdesk_eraser, letterdesk_retention TO CURRENT_USER;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE, CREATE ON SCHEMA public TO letterdesk_auditor;
GRANT USAGE ON SCHEMA public TO letterdesk_eraser;

-- Destroy the pseudonymization salt with its tenant, independently of the ledger.
CREATE TABLE public.audit_salts (
  tenant_id uuid PRIMARY KEY REFERENCES public.tenants(id) ON DELETE CASCADE,
  salt uuid NOT NULL DEFAULT gen_random_uuid()
);
ALTER TABLE public.audit_salts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_salts FORCE ROW LEVEL SECURITY;
CREATE POLICY salt_boundary ON public.audit_salts TO letterdesk_auditor
  USING (tenant_id = nullif(current_setting('app.tenant_id',true),'')::uuid);

REVOKE ALL ON public.security_audit_events, public.audit_salts FROM PUBLIC;
GRANT SELECT, INSERT ON public.security_audit_events, public.audit_salts TO letterdesk_auditor;
GRANT SELECT (user_id,tenant_id,team_id,owner) ON public.membership TO letterdesk_auditor;
GRANT SELECT (user_id,token,expires_at) ON public.auth_session TO letterdesk_auditor;
GRANT SELECT (user_id,team_id,tenant_id,id,hash,expires) ON public.api_keys TO letterdesk_auditor;
GRANT SELECT ("userId","clientId","referenceId",token,revoked,"expiresAt") ON public."oauthAccessToken" TO letterdesk_auditor;

--> statement-breakpoint
-- Never trust caller-set actor IDs. Validate the session and bind it to a live
-- membership in the transaction's workspace before exposing owner-only events.
CREATE FUNCTION public.audit_member(session_token text, require_owner boolean)
RETURNS text LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE
  member_id text;
BEGIN
  SELECT m.user_id INTO member_id
  FROM public.auth_session s
  JOIN public.membership m ON m.user_id = s.user_id
  WHERE s.token = session_token AND s.expires_at > clock_timestamp()
    AND m.tenant_id = nullif(current_setting('app.tenant_id', true),'')::uuid
    AND (m.owner OR NOT require_owner);
  IF member_id IS NULL THEN
    RAISE EXCEPTION 'Active workspace membership required' USING ERRCODE = '42501';
  END IF;
  RETURN member_id;
END $$;
ALTER FUNCTION public.audit_member OWNER TO letterdesk_auditor;
REVOKE ALL ON FUNCTION public.audit_member FROM PUBLIC;

CREATE FUNCTION public.security_history(session_token text, before_time timestamptz, before_id uuid)
RETURNS SETOF public.security_audit_events LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog AS $$
BEGIN
  PERFORM public.audit_member(session_token, true);
  RETURN QUERY
    SELECT e.* FROM public.security_audit_events e
    WHERE e.workspace_ref = current_setting('app.tenant_id')::uuid
      AND ((before_time IS NULL AND before_id IS NULL)
        OR (e.occurred_at,e.id) < (before_time,before_id))
    ORDER BY e.occurred_at DESC,e.id DESC LIMIT 51;
END $$;
ALTER FUNCTION public.security_history OWNER TO letterdesk_auditor;
REVOKE ALL ON FUNCTION public.security_history FROM PUBLIC;

--> statement-breakpoint
-- Private primitive called only by this role's SECURITY DEFINER routines.
-- Job identities and completion outcomes may outlive the workspace salt.
CREATE FUNCTION public.append_security_event(
  principal text, actor_id text, operation text, target text, target_id text,
  result text, correlation uuid, retry_key uuid, affected integer, code text
) RETURNS void LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE
  workspace uuid := current_setting('app.tenant_id')::uuid;
  secret uuid;
  actor_digest text;
  target_digest text;
BEGIN
  IF principal IN ('member','api','mcp') OR operation NOT LIKE 'erasure.%' THEN
    SELECT salt INTO secret FROM public.audit_salts WHERE tenant_id = workspace;
    IF secret IS NULL THEN
      INSERT INTO public.audit_salts(tenant_id) VALUES(workspace) ON CONFLICT DO NOTHING;
      SELECT salt INTO STRICT secret FROM public.audit_salts WHERE tenant_id = workspace;
    END IF;
  ELSE
    secret := workspace;
  END IF;

  actor_digest := encode(sha256(convert_to(secret::text || ':' || principal || ':' || actor_id,'UTF8')),'hex');
  target_digest := encode(sha256(convert_to(secret::text || ':' || target || ':' || target_id,'UTF8')),'hex');
  INSERT INTO public.security_audit_events(
    workspace_ref,actor_kind,actor_ref,action,target_kind,target_ref,outcome,
    correlation_id,event_key,affected_count,reason
  ) VALUES (
    workspace,principal,actor_digest,operation,target,target_digest,result,
    correlation,retry_key,affected,code
  ) ON CONFLICT (workspace_ref,event_key) DO NOTHING;
  IF NOT FOUND AND NOT EXISTS (
    SELECT FROM public.security_audit_events e
    WHERE e.workspace_ref = workspace AND e.event_key = retry_key
      AND e.action = operation AND e.actor_ref = actor_digest AND e.target_ref = target_digest
      AND e.correlation_id = correlation AND e.outcome = result
      AND e.reason IS NOT DISTINCT FROM code AND e.affected_count IS NOT DISTINCT FROM affected
  ) THEN
    RAISE EXCEPTION 'Conflicting security event key';
  END IF;
END $$;
ALTER FUNCTION public.append_security_event OWNER TO letterdesk_auditor;
REVOKE ALL ON FUNCTION public.append_security_event FROM PUBLIC;

--> statement-breakpoint
CREATE FUNCTION public.deny_access(session_token text, request_id uuid)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog AS $$
  SELECT public.append_security_event(
    'member', public.audit_member(session_token,false), 'access.denied',
    'workspace', current_setting('app.tenant_id'), 'denied', request_id, request_id, NULL, 'forbidden'
  );
$$;
ALTER FUNCTION public.deny_access OWNER TO letterdesk_auditor;
REVOKE ALL ON FUNCTION public.deny_access FROM PUBLIC;

CREATE FUNCTION public.deny_erasure(session_token text, request_id uuid, reason text)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog AS $$
  SELECT public.append_security_event(
    'member', public.audit_member(session_token,false), 'erasure.denied',
    'workspace', current_setting('app.tenant_id'), 'denied', request_id, request_id, NULL, reason
  );
$$;
ALTER FUNCTION public.deny_erasure OWNER TO letterdesk_auditor;
REVOKE ALL ON FUNCTION public.deny_erasure FROM PUBLIC;

CREATE FUNCTION public.deny_scope(credential_hash text, request_id uuid, source text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  workspace uuid := current_setting('app.tenant_id')::uuid;
  principal text;
BEGIN
  IF source = 'api' THEN
    SELECT k.id::text INTO principal FROM public.api_keys k
    JOIN public.membership m ON m.tenant_id = k.tenant_id AND m.team_id = k.team_id AND m.user_id = k.user_id
    WHERE k.tenant_id = workspace AND k.hash = credential_hash AND m.owner AND k.expires > clock_timestamp();
  ELSIF source = 'mcp' THEN
    SELECT t."userId" || ':' || t."clientId" INTO principal FROM public."oauthAccessToken" t
    JOIN public.membership m ON m.user_id = t."userId"
    WHERE m.tenant_id = workspace AND t.token = credential_hash AND t.revoked IS NULL
      AND t."expiresAt" > clock_timestamp() AND t."referenceId" = workspace::text || ':' || m.team_id::text;
  END IF;
  IF principal IS NULL THEN
    RAISE EXCEPTION 'Invalid credential' USING ERRCODE = '42501';
  END IF;
  PERFORM public.append_security_event(
    source,principal,'scope.denied','workspace',workspace::text,'denied',
    request_id,request_id,NULL,'insufficient_scope'
  );
END $$;
ALTER FUNCTION public.deny_scope OWNER TO letterdesk_auditor;
REVOKE ALL ON FUNCTION public.deny_scope FROM PUBLIC;

--> statement-breakpoint
CREATE FUNCTION public.audit_erasure(
  workspace_id uuid, request_id uuid, event_key uuid, scope text, phase text,
  affected_count integer, reason text, session_token text
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  operation text := 'erasure.' || phase;
  principal text := 'system';
  actor_id text := 'erasure';
  result text := 'pending';
BEGIN
  IF workspace_id IS DISTINCT FROM nullif(current_setting('app.tenant_id',true),'')::uuid THEN
    RAISE EXCEPTION 'Invalid workspace' USING ERRCODE = '42501';
  END IF;
  IF phase = 'requested' AND scope = 'workspace' THEN
    principal := 'member';
    actor_id := public.audit_member(session_token,true);
  ELSIF session_token IS NOT NULL THEN
    RAISE EXCEPTION 'Unexpected session';
  ELSIF phase = 'requested' AND scope = 'conversation' THEN
    principal := 'support';
    actor_id := 'support';
    operation := 'support.requested';
  ELSIF phase = 'completed' THEN
    result := 'success';
  ELSIF phase = 'failed' THEN
    result := 'failure';
  ELSIF phase IS DISTINCT FROM 'retry' THEN
    RAISE EXCEPTION 'Invalid phase';
  END IF;
  PERFORM public.append_security_event(
    principal,actor_id,operation,scope,request_id::text,result,request_id,event_key,affected_count,reason
  );
END $$;
ALTER FUNCTION public.audit_erasure OWNER TO letterdesk_auditor;
REVOKE ALL ON FUNCTION public.audit_erasure FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.audit_erasure TO letterdesk_eraser;

--> statement-breakpoint
-- AFTER triggers cover cascades, OAuth adapter writes, old app versions and
-- operations performed by jobs. No secrets or row images enter the ledger.
CREATE FUNCTION public.audit_mutation()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  previous_scope text := current_setting('app.tenant_id',true);
  session_token text := nullif(current_setting('app.audit_session',true),'');
  workspace uuid;
  principal text := 'system';
  actor_id text := 'runtime';
  target text := TG_ARGV[0];
  target_id text;
  operation text;
  event_id uuid := gen_random_uuid();
  changed record;
BEGIN
  IF TG_OP = 'DELETE' THEN
    changed := OLD;
    operation := TG_ARGV[3];
  ELSIF TG_OP = 'INSERT' THEN
    changed := NEW;
    operation := TG_ARGV[1];
  ELSE
    IF NEW IS NOT DISTINCT FROM OLD THEN
      RETURN NULL;
    END IF;
    changed := NEW;
    operation := TG_ARGV[2];
  END IF;

  IF target = 'consent' THEN
    -- Better Auth writes outside scoped transactions. Bind to the workspace
    -- encoded in the consent grant, never to the user's next membership.
    IF changed."referenceId" IS NULL OR changed."referenceId" !~ '^[0-9a-f-]{36}:[0-9a-f-]{36}$' THEN
      RETURN NULL;
    END IF;
    workspace := split_part(changed."referenceId",':',1)::uuid;
    target_id := changed.id;
  ELSE
    workspace := changed.tenant_id;
    IF target = 'membership' THEN
      target_id := changed.user_id;
    ELSIF target = 'channel' THEN
      target_id := changed.kind;
    ELSE
      target_id := changed.id::text;
    END IF;
  END IF;

  PERFORM set_config('app.tenant_id',workspace::text,true);
  IF session_token IS NOT NULL THEN
    actor_id := public.audit_member(session_token,false);
    principal := 'member';
  END IF;
  PERFORM public.append_security_event(
    principal,actor_id,target || '.' || operation,target,target_id,'success',
    event_id,event_id,NULL,NULL
  );
  PERFORM set_config('app.tenant_id',coalesce(previous_scope,''),true);
  RETURN NULL;
END $$;
ALTER FUNCTION public.audit_mutation OWNER TO letterdesk_auditor;
REVOKE ALL ON FUNCTION public.audit_mutation FROM PUBLIC;

CREATE TRIGGER membership_audit AFTER INSERT OR UPDATE OR DELETE ON public.membership
  FOR EACH ROW WHEN (current_user <> 'letterdesk_eraser')
  EXECUTE FUNCTION public.audit_mutation('membership','add','change','remove');
CREATE TRIGGER invite_audit AFTER INSERT OR UPDATE OR DELETE ON public.team_invites
  FOR EACH ROW WHEN (current_user <> 'letterdesk_eraser')
  EXECUTE FUNCTION public.audit_mutation('invite','create','change','remove');
CREATE TRIGGER channel_audit AFTER INSERT OR UPDATE OR DELETE ON public.channels
  FOR EACH ROW WHEN (current_user <> 'letterdesk_eraser')
  EXECUTE FUNCTION public.audit_mutation('channel','create','change','remove');
-- last_used is an activity timestamp, not a credential change.
CREATE TRIGGER key_audit AFTER INSERT OR UPDATE OF hash,scopes,expires,user_id,team_id OR DELETE ON public.api_keys
  FOR EACH ROW WHEN (current_user <> 'letterdesk_eraser')
  EXECUTE FUNCTION public.audit_mutation('key','create','change','revoke');
CREATE TRIGGER connector_audit_event AFTER INSERT OR UPDATE OR DELETE ON public.mcp_connectors
  FOR EACH ROW WHEN (current_user <> 'letterdesk_eraser')
  EXECUTE FUNCTION public.audit_mutation('connector','create','change','remove');
CREATE TRIGGER consent_audit AFTER INSERT OR UPDATE OR DELETE ON public."oauthConsent"
  FOR EACH ROW WHEN (current_user <> 'letterdesk_eraser')
  EXECUTE FUNCTION public.audit_mutation('consent','grant','change','revoke');
REVOKE CREATE ON SCHEMA public FROM letterdesk_auditor;

--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'letterdesk_runtime') THEN
    REVOKE CREATE ON SCHEMA public FROM letterdesk_runtime;
    REVOKE ALL ON public.security_audit_events,public.audit_salts FROM letterdesk_runtime;
    REVOKE ALL ON FUNCTION public.audit_mutation,public.audit_member,public.append_security_event,
      public.audit_erasure FROM letterdesk_runtime;
    GRANT EXECUTE ON FUNCTION public.security_history,public.deny_erasure,
      public.deny_access,public.deny_scope TO letterdesk_runtime;
  END IF;
END $$;

--> statement-breakpoint
-- No application scheduler or application grants. An operator runs the
-- no-argument function and records the returned receipt in the change log.
CREATE TABLE public.security_expiry_runs (
  run_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cutoff timestamptz NOT NULL,
  removed bigint NOT NULL CHECK (removed >= 0),
  executed_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
REVOKE ALL ON public.security_expiry_runs FROM PUBLIC;
GRANT USAGE, CREATE ON SCHEMA public TO letterdesk_retention;
GRANT SELECT, INSERT ON public.security_expiry_runs TO letterdesk_retention;
GRANT SELECT (occurred_at), DELETE ON public.security_audit_events TO letterdesk_retention;
CREATE POLICY expired_events ON public.security_audit_events TO letterdesk_retention
  USING (occurred_at < statement_timestamp() - interval '8760 hours');

CREATE FUNCTION public.expire_security_history()
RETURNS TABLE(run_id uuid, cutoff timestamptz, removed bigint)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  boundary timestamptz := statement_timestamp() - interval '8760 hours';
  total bigint;
BEGIN
  DELETE FROM public.security_audit_events WHERE occurred_at < boundary;
  GET DIAGNOSTICS total = ROW_COUNT;
  RETURN QUERY
    INSERT INTO public.security_expiry_runs AS receipt(cutoff,removed)
    VALUES(boundary,total)
    RETURNING receipt.run_id,receipt.cutoff,receipt.removed;
END $$;
REVOKE ALL ON FUNCTION public.expire_security_history FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.expire_security_history TO CURRENT_USER;
ALTER FUNCTION public.expire_security_history OWNER TO letterdesk_retention;
REVOKE CREATE ON SCHEMA public FROM letterdesk_retention;
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'letterdesk_runtime') THEN
    REVOKE ALL ON public.security_expiry_runs FROM letterdesk_runtime;
    REVOKE ALL ON FUNCTION public.expire_security_history FROM letterdesk_runtime;
  END IF;
END $$;
