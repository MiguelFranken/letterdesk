-- Run after promotion. Older inbox workers still read config.routes.length.
-- Keep decision history as an audit trail and preserve active job versions.
DO $cleanup$
BEGIN
  IF EXISTS (SELECT FROM decision_jobs WHERE status IN ('queued', 'running')) THEN
    RAISE EXCEPTION 'Wait for inbox decisions to finish';
  END IF;

  UPDATE decision_policies
  SET config = jsonb_set(config - 'team' - 'routes', '{tags}', (
    SELECT coalesce(jsonb_agg(tag - 'team' ORDER BY position), '[]'::jsonb)
    FROM jsonb_array_elements(config->'tags') WITH ORDINALITY AS tags(tag, position)
  ))
  WHERE config ?| ARRAY['team', 'routes'] OR config @? '$.tags[*].team';

  UPDATE thread_decisions
  SET data = data - 'team'
  WHERE data ? 'team';
END $cleanup$;
