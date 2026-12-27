CREATE TABLE "erased_deliveries" (
	"tenant_id" uuid NOT NULL,
	"digest" text NOT NULL,
	CONSTRAINT "erased_deliveries_tenant_id_digest_pk" PRIMARY KEY("tenant_id","digest")
);
--> statement-breakpoint
ALTER TABLE "erased_deliveries" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "erasure_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"thread" uuid,
	"status" text DEFAULT 'pending' NOT NULL,
	"reason" text,
	"attempts" integer DEFAULT 0 NOT NULL,
	"affected" integer DEFAULT 0 NOT NULL,
	"subscriptions_removed" boolean DEFAULT false NOT NULL,
	"memory_removed" boolean DEFAULT false NOT NULL,
	"review_ids" uuid[],
	"updated" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "erasure_requests_tenant_id_thread_unique" UNIQUE NULLS NOT DISTINCT("tenant_id","thread"),
	CONSTRAINT "erasure_status" CHECK (status in ('pending', 'failed', 'review', 'completed'))
);
--> statement-breakpoint
ALTER TABLE "erasure_requests" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "erasure_boundary" ON "erased_deliveries" AS PERMISSIVE FOR ALL TO public USING (tenant_id = nullif(current_setting('app.tenant_id',true),'')::uuid);--> statement-breakpoint
CREATE POLICY "erasure_boundary" ON "erasure_requests" AS PERMISSIVE FOR ALL TO public USING (tenant_id = nullif(current_setting('app.tenant_id',true),'')::uuid);
--> statement-breakpoint
-- This role owns the functions, not the tenant tables. Tenant RLS remains active.
ALTER TABLE public.erasure_requests FORCE ROW LEVEL SECURITY;
ALTER TABLE public.erased_deliveries FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.erasure_requests, public.erased_deliveries FROM PUBLIC;
GRANT USAGE, CREATE ON SCHEMA public TO letterdesk_eraser;
GRANT SELECT, DELETE ON public.tenants, public.teams, public.membership,
  public.team_invites, public.channels, public.instagram_routes, public.instagram_profiles,
  public.workspace_messages, public.workspace_notes, public.workspace_settlements,
  public.agent_profiles, public.mcp_connectors, public.connector_audit, public.api_keys,
  public.api_receipts, public.api_events, public.draft_settings, public.draft_runs,
  public.reply_drafts, public.decision_policies, public.decision_jobs, public.thread_decisions,
  public.decision_history, public.auth_rate_limit, public.auth_session, public."oauthAccessToken",
  public."oauthRefreshToken", public."oauthConsent" TO letterdesk_eraser;
GRANT UPDATE (enabled, version) ON public.channels TO letterdesk_eraser;
GRANT UPDATE (status) ON public.draft_runs, public.decision_jobs TO letterdesk_eraser;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.inbox_versions, public.erasure_requests,
  public.erased_deliveries TO letterdesk_eraser;
--> statement-breakpoint
CREATE FUNCTION public.erasure_fenced(workspace uuid, conversation uuid DEFAULT NULL, provider text DEFAULT NULL)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  previous_scope text := current_setting('app.tenant_id', true);
  fenced boolean;
BEGIN
  PERFORM set_config('app.tenant_id', workspace::text, true);
  fenced := EXISTS (
    SELECT FROM public.erasure_requests
    WHERE tenant_id = workspace AND (thread IS NULL OR thread = conversation)
  ) OR (provider IS NOT NULL AND EXISTS (
    SELECT FROM public.erased_deliveries WHERE tenant_id = workspace
      AND digest = encode(sha256(convert_to(workspace::text || ':' || provider, 'UTF8')), 'hex')
  ));
  PERFORM set_config('app.tenant_id', coalesce(previous_scope,''), true);
  RETURN fenced;
END $$;
--> statement-breakpoint
CREATE FUNCTION public.memory_review_pending(workspace uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog AS $$
  SELECT EXISTS (
    SELECT FROM public.erasure_requests WHERE tenant_id = workspace AND status = 'review'
  )
$$;
--> statement-breakpoint
-- Even stale workflow versions cannot repopulate an erased thread.
CREATE FUNCTION public.guard_erased_thread() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE
  provider text;
BEGIN
  IF TG_TABLE_NAME = 'workspace_messages' THEN
    provider := NEW.provider_id;
  END IF;
  IF public.erasure_fenced(NEW.tenant_id, NEW.thread, provider) THEN
    RAISE EXCEPTION 'Erased conversation';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
DO $$
DECLARE
  source text;
BEGIN
  FOREACH source IN ARRAY ARRAY[
    'workspace_messages', 'workspace_notes', 'workspace_settlements', 'reply_drafts',
    'draft_runs', 'decision_jobs', 'thread_decisions', 'decision_history'
  ] LOOP
    EXECUTE format(
      'CREATE TRIGGER guard_erased BEFORE INSERT OR UPDATE ON public.%I
       FOR EACH ROW EXECUTE FUNCTION public.guard_erased_thread()', source
    );
  END LOOP;
END $$;
--> statement-breakpoint
CREATE FUNCTION public.guard_instagram_profile() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  IF EXISTS (
    SELECT FROM public.workspace_messages WHERE tenant_id = NEW.tenant_id
      AND sender = NEW.sender AND recipient = 'instagram:' || NEW.account_id AND status = 'received'
  ) THEN
    RETURN NEW;
  END IF;
  RETURN NULL;
END $$;
--> statement-breakpoint
CREATE TRIGGER guard_profile BEFORE INSERT OR UPDATE ON public.instagram_profiles
FOR EACH ROW EXECUTE FUNCTION public.guard_instagram_profile();
--> statement-breakpoint
CREATE FUNCTION public.request_workspace_erasure(workspace uuid, actor text, session_token text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  previous_scope text := current_setting('app.tenant_id', true);
  request_id uuid;
BEGIN
  PERFORM set_config('app.tenant_id', workspace::text, true);
  PERFORM pg_advisory_xact_lock(hashtextextended(workspace::text, 374));
  IF NOT EXISTS (
    SELECT FROM public.auth_session s JOIN public.membership m ON s.user_id = m.user_id
    WHERE s.token = session_token AND s.user_id = actor AND m.tenant_id = workspace AND m.owner
      AND s.expires_at > clock_timestamp()
      AND s.created_at BETWEEN clock_timestamp() - interval '5 minutes' AND clock_timestamp()
  ) THEN
    RAISE EXCEPTION 'Fresh owner session required';
  END IF;

  -- Old deployments may have jobs in flight. Invalidate their version and
  -- claims atomically with the fence, before the guard rejects thread writes.
  IF NOT public.erasure_fenced(workspace) THEN
    UPDATE public.channels SET enabled = false, version = gen_random_uuid()
      WHERE tenant_id = workspace AND enabled;
    UPDATE public.draft_runs SET status = 'skipped'
      WHERE tenant_id = workspace AND status IN ('queued','running');
    UPDATE public.decision_jobs SET status = 'skipped'
      WHERE tenant_id = workspace AND status IN ('queued','running','scheduled');
  END IF;

  INSERT INTO public.erasure_requests(tenant_id) VALUES(workspace)
    ON CONFLICT DO NOTHING RETURNING id INTO request_id;
  IF request_id IS NULL THEN
    SELECT id INTO STRICT request_id FROM public.erasure_requests WHERE tenant_id = workspace AND thread IS NULL;
    PERFORM set_config('app.tenant_id', coalesce(previous_scope,''), true);
    RETURN request_id;
  END IF;

  PERFORM public.audit_erasure(workspace, request_id, request_id, 'workspace', 'requested', NULL, NULL, session_token);
  PERFORM set_config('app.tenant_id', coalesce(previous_scope,''), true);
  RETURN request_id;
END $$;
--> statement-breakpoint
-- Shared, private primitive. The only callers are trusted functions below.
CREATE FUNCTION public.remove_correspondence(workspace uuid, conversation uuid)
RETURNS integer LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE
  affected integer;
  source text;
  remains boolean;
  sources text[] := ARRAY[
    'decision_jobs', 'decision_history', 'thread_decisions', 'reply_drafts', 'draft_runs',
    'workspace_notes', 'workspace_settlements', 'workspace_messages'
  ];
BEGIN
  IF conversation IS NOT NULL THEN
    INSERT INTO public.erased_deliveries(tenant_id, digest)
    SELECT workspace, encode(sha256(convert_to(workspace::text || ':' || provider_id, 'UTF8')), 'hex')
    FROM public.workspace_messages
    WHERE tenant_id = workspace AND thread = conversation AND provider_id IS NOT NULL
    ON CONFLICT DO NOTHING;

    DELETE FROM public.api_receipts WHERE tenant_id = workspace AND (
      result->>'thread' = conversation::text OR result->>'id' IN (
        SELECT id::text FROM public.workspace_messages WHERE tenant_id = workspace AND thread = conversation
        UNION ALL
        SELECT id::text FROM public.reply_drafts WHERE tenant_id = workspace AND thread = conversation
      )
    );

    DELETE FROM public.instagram_profiles p
    WHERE p.tenant_id = workspace AND EXISTS (
      SELECT FROM public.workspace_messages m WHERE m.tenant_id = workspace AND m.thread = conversation
        AND m.sender = p.sender AND m.recipient = 'instagram:' || p.account_id
    ) AND NOT EXISTS (
      SELECT FROM public.workspace_messages m WHERE m.tenant_id = workspace AND m.thread <> conversation
        AND ((m.sender = p.sender AND m.recipient = 'instagram:' || p.account_id)
          OR (m.recipient = p.sender AND m.sender = 'instagram:' || p.account_id))
    );
  END IF;

  FOREACH source IN ARRAY sources LOOP
    EXECUTE format('DELETE FROM public.%I WHERE tenant_id = $1 AND ($2 IS NULL OR thread = $2)', source)
      USING workspace, conversation;
    IF source = 'workspace_messages' THEN
      GET DIAGNOSTICS affected = ROW_COUNT;
    END IF;
    EXECUTE format('SELECT EXISTS (SELECT FROM public.%I WHERE tenant_id = $1 AND ($2 IS NULL OR thread = $2))', source)
      INTO remains USING workspace, conversation;
    IF remains THEN
      RAISE EXCEPTION 'Erasure verification failed';
    END IF;
  END LOOP;

  DELETE FROM public.inbox_versions WHERE tenant_id = workspace AND scope = 'history:' || conversation;
  RETURN affected;
END $$;
--> statement-breakpoint
CREATE FUNCTION public.remove_workspace(workspace uuid)
RETURNS integer LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE
  affected integer;
  members text[];
BEGIN
  affected := public.remove_correspondence(workspace, NULL);
  SELECT array_agg(user_id) INTO members FROM public.membership WHERE tenant_id = workspace;
  DELETE FROM public.auth_rate_limit WHERE key = 'team-invite:' || workspace;
  DELETE FROM public.auth_session WHERE user_id = ANY(members);
  DELETE FROM public."oauthAccessToken" WHERE "referenceId" LIKE workspace::text || ':%';
  DELETE FROM public."oauthRefreshToken" WHERE "referenceId" LIKE workspace::text || ':%';
  DELETE FROM public."oauthConsent" WHERE "referenceId" LIKE workspace::text || ':%';
  DELETE FROM public.api_keys WHERE tenant_id = workspace;
  DELETE FROM public.api_events WHERE tenant_id = workspace;
  DELETE FROM public.api_receipts WHERE tenant_id = workspace;
  DELETE FROM public.instagram_profiles WHERE tenant_id = workspace;
  DELETE FROM public.instagram_routes WHERE tenant_id = workspace;
  DELETE FROM public.channels WHERE tenant_id = workspace;
  DELETE FROM public.decision_policies WHERE tenant_id = workspace;
  DELETE FROM public.mcp_connectors WHERE tenant_id = workspace;
  DELETE FROM public.connector_audit WHERE tenant_id = workspace;
  DELETE FROM public.membership WHERE tenant_id = workspace;
  DELETE FROM public.teams WHERE tenant_id = workspace;
  DELETE FROM public.inbox_versions WHERE tenant_id = workspace;
  DELETE FROM public.erased_deliveries WHERE tenant_id = workspace;
  DELETE FROM public.erasure_requests WHERE tenant_id = workspace AND thread IS NOT NULL;

  -- All ordinary workspace tables have an immediate tenant FK. A surviving
  -- child makes this statement fail, rolling back the whole store operation.
  DELETE FROM public.tenants WHERE id = workspace;
  IF NOT FOUND OR EXISTS (SELECT FROM public.tenants WHERE id = workspace)
     OR EXISTS (SELECT FROM public.auth_session WHERE user_id = ANY(members))
     OR EXISTS (SELECT FROM public."oauthAccessToken" WHERE "referenceId" LIKE workspace::text || ':%')
     OR EXISTS (SELECT FROM public."oauthRefreshToken" WHERE "referenceId" LIKE workspace::text || ':%')
     OR EXISTS (SELECT FROM public."oauthConsent" WHERE "referenceId" LIKE workspace::text || ':%') THEN
    RAISE EXCEPTION 'Erasure verification failed';
  END IF;
  RETURN affected;
END $$;
--> statement-breakpoint
-- The workflow can advance only a previously authorized request. Its advisory
-- lock spans each external step and checkpoint. A lost response can be replayed.
CREATE FUNCTION public.advance_workspace_erasure(workspace uuid, request_id uuid, operation text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  previous_scope text := current_setting('app.tenant_id', true);
  job public.erasure_requests;
  stage text;
  removed integer;
BEGIN
  PERFORM set_config('app.tenant_id', workspace::text, true);
  PERFORM pg_advisory_xact_lock(hashtextextended(workspace::text, 374));
  SELECT * INTO STRICT job FROM public.erasure_requests
    WHERE tenant_id = workspace AND thread IS NULL AND id = request_id FOR UPDATE;
  IF job.status = 'completed' THEN
    PERFORM set_config('app.tenant_id', coalesce(previous_scope,''), true);
    RETURN 'completed';
  END IF;

  stage := CASE WHEN NOT job.subscriptions_removed THEN 'subscriptions'
                WHEN NOT job.memory_removed THEN 'memory'
                ELSE 'purge' END;
  IF operation = 'inspect' THEN
    PERFORM set_config('app.tenant_id', coalesce(previous_scope,''), true);
    RETURN stage;
  ELSIF operation = 'begin' THEN
    IF job.attempts > 0 OR job.status = 'failed' THEN
      PERFORM public.audit_erasure(workspace, request_id, gen_random_uuid(), 'workspace', 'retry', NULL, NULL, NULL);
    END IF;
    UPDATE public.erasure_requests SET status = 'pending', reason = NULL,
      attempts = attempts + 1, updated = now() WHERE id = request_id;
  ELSIF operation IN ('queue_failed', 'subscription_failed', 'blob_failed', 'store_failed') THEN
    IF job.status <> 'failed' AND (
      (operation = 'queue_failed' AND job.attempts = 0)
      OR (operation = 'subscription_failed' AND stage = 'subscriptions')
      OR (operation = 'blob_failed' AND stage = 'memory')
      OR operation = 'store_failed'
    ) THEN
      UPDATE public.erasure_requests SET status = 'failed', reason = operation, updated = now()
        WHERE id = request_id;
      PERFORM public.audit_erasure(workspace, request_id, gen_random_uuid(), 'workspace', 'failed', NULL, operation, NULL);
    END IF;
  ELSIF operation IS DISTINCT FROM stage THEN
    RAISE EXCEPTION 'Invalid erasure stage';
  ELSIF stage = 'purge' THEN
    removed := public.remove_workspace(workspace);
    UPDATE public.erasure_requests SET status = 'completed', reason = NULL,
      affected = removed, updated = now() WHERE id = request_id;
    PERFORM public.audit_erasure(workspace, request_id, gen_random_uuid(), 'workspace', 'completed', removed, NULL, NULL);
  ELSE
    UPDATE public.erasure_requests SET
      subscriptions_removed = subscriptions_removed OR stage = 'subscriptions',
      memory_removed = memory_removed OR stage = 'memory', updated = now()
      WHERE id = request_id;
  END IF;
  PERFORM set_config('app.tenant_id', coalesce(previous_scope,''), true);
  RETURN stage;
END $$;
--> statement-breakpoint
-- Support receives counts and a version only. The caller must explicitly
-- confirm the exact conversation and version after verifying the request.
CREATE FUNCTION public.preview_conversation_erasure(workspace uuid, conversation uuid)
RETURNS TABLE(messages integer, notes integer, drafts integer, revision text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  previous_scope text := current_setting('app.tenant_id', true);
BEGIN
  PERFORM set_config('app.tenant_id', workspace::text, true);
  IF conversation IS NULL OR public.erasure_fenced(workspace, conversation) THEN
    RAISE EXCEPTION 'Conversation unavailable';
  END IF;
  RETURN QUERY
    WITH items AS (
      SELECT 'message' AS kind, id::text AS revision FROM public.workspace_messages
        WHERE tenant_id = workspace AND thread = conversation
      UNION ALL SELECT 'note', id::text FROM public.workspace_notes
        WHERE tenant_id = workspace AND thread = conversation
      UNION ALL SELECT 'draft', version::text FROM public.reply_drafts
        WHERE tenant_id = workspace AND thread = conversation
    )
    SELECT count(*) FILTER (WHERE kind = 'message')::integer,
      count(*) FILTER (WHERE kind = 'note')::integer,
      count(*) FILTER (WHERE kind = 'draft')::integer,
      encode(sha256(convert_to(workspace::text || conversation::text ||
        string_agg(i.kind || i.revision, ',' ORDER BY i.kind, i.revision), 'UTF8')), 'hex')
    FROM items i HAVING count(*) FILTER (WHERE kind = 'message') > 0;
  PERFORM set_config('app.tenant_id', coalesce(previous_scope,''), true);
END $$;
--> statement-breakpoint
CREATE FUNCTION public.erase_conversation(workspace uuid, conversation uuid, expected text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  previous_scope text := current_setting('app.tenant_id', true);
  request_id uuid;
  current_revision text;
  removed integer;
BEGIN
  PERFORM set_config('app.tenant_id', workspace::text, true);
  PERFORM pg_advisory_xact_lock(hashtextextended(workspace::text, 374));
  SELECT revision INTO STRICT current_revision FROM public.preview_conversation_erasure(workspace, conversation);
  IF expected IS DISTINCT FROM current_revision THEN
    RAISE EXCEPTION 'Preview changed';
  END IF;
  INSERT INTO public.erasure_requests(tenant_id, thread, status, reason, review_ids)
    SELECT workspace, conversation, 'review', 'review_required', array_agg(id)
    FROM public.workspace_messages WHERE tenant_id = workspace AND thread = conversation
    RETURNING id INTO request_id;
  PERFORM public.audit_erasure(workspace, request_id, request_id, 'conversation', 'requested', NULL, NULL, NULL);
  removed := public.remove_correspondence(workspace, conversation);
  UPDATE public.erasure_requests SET affected = removed WHERE id = request_id;
  INSERT INTO public.inbox_versions(tenant_id, scope, pending) VALUES (workspace, 'erasure', false)
    ON CONFLICT (tenant_id, scope) DO UPDATE SET version = excluded.version;
  PERFORM set_config('app.tenant_id', coalesce(previous_scope,''), true);
  RETURN request_id;
END $$;
--> statement-breakpoint
CREATE FUNCTION public.review_conversation_erasure(workspace uuid, request_id uuid, operation text)
RETURNS uuid[] LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  previous_scope text := current_setting('app.tenant_id', true);
  job public.erasure_requests;
BEGIN
  PERFORM set_config('app.tenant_id', workspace::text, true);
  PERFORM pg_advisory_xact_lock(hashtextextended(workspace::text, 374));
  SELECT * INTO STRICT job FROM public.erasure_requests
    WHERE tenant_id = workspace AND id = request_id AND thread IS NOT NULL FOR UPDATE;
  IF job.status = 'completed' THEN
    PERFORM set_config('app.tenant_id', coalesce(previous_scope,''), true);
    RETURN NULL;
  END IF;
  IF operation = 'complete' THEN
    UPDATE public.erasure_requests SET status = 'completed', reason = NULL, memory_removed = true,
      review_ids = NULL, updated = now() WHERE id = request_id;
    PERFORM public.audit_erasure(workspace, request_id, gen_random_uuid(), 'conversation', 'completed', job.affected, NULL, NULL);
  ELSIF operation = 'failed' THEN
    UPDATE public.erasure_requests SET attempts = attempts + 1, updated = now() WHERE id = request_id;
    PERFORM public.audit_erasure(workspace, request_id, gen_random_uuid(), 'conversation', 'failed', NULL, 'review_required', NULL);
  ELSIF operation = 'inspect' AND job.attempts > 0 THEN
    PERFORM public.audit_erasure(workspace, request_id, gen_random_uuid(), 'conversation', 'retry', NULL, NULL, NULL);
  END IF;
  PERFORM set_config('app.tenant_id', coalesce(previous_scope,''), true);
  RETURN job.review_ids;
END $$;
--> statement-breakpoint
DO $$
DECLARE
  routine text;
BEGIN
  FOREACH routine IN ARRAY ARRAY[
    'erasure_fenced', 'memory_review_pending', 'request_workspace_erasure',
    'advance_workspace_erasure', 'remove_workspace', 'remove_correspondence',
    'preview_conversation_erasure', 'erase_conversation', 'review_conversation_erasure'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%I FROM PUBLIC', routine);
    EXECUTE format('ALTER FUNCTION public.%I OWNER TO letterdesk_eraser', routine);
  END LOOP;
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'letterdesk_runtime') THEN
    REVOKE ALL ON public.erasure_requests, public.erased_deliveries FROM letterdesk_runtime;
    GRANT EXECUTE ON FUNCTION public.erasure_fenced, public.memory_review_pending,
      public.request_workspace_erasure, public.advance_workspace_erasure TO letterdesk_runtime;
  END IF;
END $$;
REVOKE CREATE ON SCHEMA public FROM letterdesk_eraser;
