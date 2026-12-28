CREATE TABLE "glucose_readings" (
	"user_id" uuid NOT NULL,
	"measured_at" bigint NOT NULL,
	"mgdl" integer NOT NULL,
	"trend" text NOT NULL,
	CONSTRAINT "glucose_readings_user_id_measured_at_pk" PRIMARY KEY("user_id","measured_at")
);
--> statement-breakpoint
DROP INDEX "api_tokens_user_id_kind_index";--> statement-breakpoint
ALTER TABLE "glucose_readings" ADD CONSTRAINT "glucose_readings_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "api_tokens_user_id_kind_index" ON "api_tokens" USING btree ("user_id","kind") WHERE kind in ('steps', 'glucose');