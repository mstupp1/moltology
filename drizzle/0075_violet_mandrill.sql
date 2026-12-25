CREATE TABLE "leaderboard_weekly_honors" (
	"weekStart" timestamp NOT NULL,
	"rank" smallint NOT NULL,
	"userId" text NOT NULL,
	"xp" integer NOT NULL,
	"settledAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "leaderboard_weekly_honors_weekStart_rank_pk" PRIMARY KEY("weekStart","rank")
);
--> statement-breakpoint
ALTER TABLE "leaderboard_weekly_honors" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "leaderboard_weekly_honors" ADD CONSTRAINT "leaderboard_weekly_honors_userId_profiles_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "leaderboard_weekly_honors_user_idx" ON "leaderboard_weekly_honors" USING btree ("userId");--> statement-breakpoint
CREATE INDEX "profiles_is_simulated_updated_idx" ON "profiles" USING btree ("isSimulated","updatedAt");--> statement-breakpoint
CREATE INDEX "profiles_updated_at_idx" ON "profiles" USING btree ("updatedAt");--> statement-breakpoint
CREATE POLICY "leaderboard_weekly_honors_server_only" ON "leaderboard_weekly_honors" AS PERMISSIVE FOR ALL TO public USING (NULLIF(current_setting('request.jwt.claims', true), '') IS NULL) WITH CHECK (NULLIF(current_setting('request.jwt.claims', true), '') IS NULL);