CREATE TABLE IF NOT EXISTS "messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"thread" uuid NOT NULL,
	"provider_id" text,
	"internet_id" text,
	"sender" text NOT NULL,
	"recipient" text NOT NULL,
	"subject" text NOT NULL,
	"body" text NOT NULL,
	"status" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "messages_provider_id_key" UNIQUE("provider_id"),
	CONSTRAINT "messages_status_check" CHECK ("messages"."status" in ('received','pending','sent','failed'))
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "thread_time" ON "messages" USING btree ("thread","created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "internet_id" ON "messages" USING btree ("internet_id");