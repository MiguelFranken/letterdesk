CREATE TABLE "thread_settlements" (
	"thread" uuid PRIMARY KEY NOT NULL,
	"received_digest" text NOT NULL,
	"settled_at" timestamp with time zone DEFAULT now() NOT NULL
);
