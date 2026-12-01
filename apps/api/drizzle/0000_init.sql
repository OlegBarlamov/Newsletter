CREATE TABLE "analyses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"article_id" uuid NOT NULL,
	"result" jsonb,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "analyses_article_id_unique" UNIQUE("article_id")
);
--> statement-breakpoint
CREATE TABLE "articles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"url" text NOT NULL,
	"url_normalized" text NOT NULL,
	"title" text NOT NULL,
	"source_id" text NOT NULL,
	"outlet" text NOT NULL,
	"published_at" timestamp with time zone,
	"snippet" text,
	"content_text" text NOT NULL,
	"content_status" text NOT NULL,
	"fetched_at" timestamp with time zone NOT NULL,
	CONSTRAINT "articles_url_normalized_unique" UNIQUE("url_normalized")
);
--> statement-breakpoint
ALTER TABLE "analyses" ADD CONSTRAINT "analyses_article_id_articles_id_fk" FOREIGN KEY ("article_id") REFERENCES "public"."articles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "analyses_created_at_idx" ON "analyses" USING btree ("created_at");