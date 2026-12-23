DROP INDEX "api_tokens_user_id_kind_index";--> statement-breakpoint
ALTER TABLE "api_tokens" ADD COLUMN "name" text;--> statement-breakpoint
CREATE UNIQUE INDEX "api_tokens_user_id_kind_index" ON "api_tokens" USING btree ("user_id","kind") WHERE kind = 'steps';