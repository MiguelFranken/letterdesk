BEGIN;
DROP VIEW IF EXISTS messages, conversation_notes, thread_settlements;
DROP INDEX IF EXISTS rolling_provider, rolling_thread;
COMMIT;
