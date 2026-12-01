CREATE TABLE "pokes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"userAId" text NOT NULL,
	"userBId" text NOT NULL,
	"lastPokerId" text NOT NULL,
	"lastAction" text NOT NULL,
	"count" integer DEFAULT 1 NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "pokes" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "pokes" ADD CONSTRAINT "pokes_userAId_profiles_id_fk" FOREIGN KEY ("userAId") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pokes" ADD CONSTRAINT "pokes_userBId_profiles_id_fk" FOREIGN KEY ("userBId") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pokes" ADD CONSTRAINT "pokes_lastPokerId_profiles_id_fk" FOREIGN KEY ("lastPokerId") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "pokes_pair_unique" ON "pokes" USING btree ("userAId","userBId");--> statement-breakpoint
CREATE INDEX "pokes_user_b_idx" ON "pokes" USING btree ("userBId");--> statement-breakpoint
CREATE POLICY "pokes_server_only" ON "pokes" AS PERMISSIVE FOR ALL TO public USING (NULLIF(current_setting('request.jwt.claims', true), '') IS NULL) WITH CHECK (NULLIF(current_setting('request.jwt.claims', true), '') IS NULL);