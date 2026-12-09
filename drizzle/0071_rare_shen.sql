CREATE TABLE "daily_question_attempts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"userId" text NOT NULL,
	"questionId" uuid NOT NULL,
	"date" text NOT NULL,
	"selectedIndex" integer NOT NULL,
	"correct" boolean NOT NULL,
	"xpAwarded" integer DEFAULT 0 NOT NULL,
	"gemsAwarded" integer DEFAULT 0 NOT NULL,
	"answeredAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "daily_question_attempts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "daily_questions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"date" text NOT NULL,
	"slug" text NOT NULL,
	"category" text NOT NULL,
	"prompt" text NOT NULL,
	"choices" jsonb NOT NULL,
	"correctIndex" integer NOT NULL,
	"explanation" text NOT NULL,
	"sourceLabel" text,
	"sourceHref" text,
	"weekKey" text,
	"status" text DEFAULT 'published' NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "daily_questions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "daily_question_attempts" ADD CONSTRAINT "daily_question_attempts_userId_profiles_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "daily_question_attempts" ADD CONSTRAINT "daily_question_attempts_questionId_daily_questions_id_fk" FOREIGN KEY ("questionId") REFERENCES "public"."daily_questions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "daily_question_attempts_user_question_uidx" ON "daily_question_attempts" USING btree ("userId","questionId");--> statement-breakpoint
CREATE UNIQUE INDEX "daily_question_attempts_user_date_uidx" ON "daily_question_attempts" USING btree ("userId","date");--> statement-breakpoint
CREATE INDEX "daily_question_attempts_user_answered_idx" ON "daily_question_attempts" USING btree ("userId","answeredAt");--> statement-breakpoint
CREATE UNIQUE INDEX "daily_questions_date_uidx" ON "daily_questions" USING btree ("date");--> statement-breakpoint
CREATE UNIQUE INDEX "daily_questions_slug_uidx" ON "daily_questions" USING btree ("slug");--> statement-breakpoint
CREATE POLICY "daily_question_attempts_server_only" ON "daily_question_attempts" AS PERMISSIVE FOR ALL TO public USING (NULLIF(current_setting('request.jwt.claims', true), '') IS NULL) WITH CHECK (NULLIF(current_setting('request.jwt.claims', true), '') IS NULL);--> statement-breakpoint
CREATE POLICY "daily_questions_server_only" ON "daily_questions" AS PERMISSIVE FOR ALL TO public USING (NULLIF(current_setting('request.jwt.claims', true), '') IS NULL) WITH CHECK (NULLIF(current_setting('request.jwt.claims', true), '') IS NULL);