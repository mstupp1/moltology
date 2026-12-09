CREATE TABLE "moltmatch_swipes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"viewerId" text NOT NULL,
	"targetId" text NOT NULL,
	"direction" text NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "moltmatch_swipes" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "moltmatch_swipes" ADD CONSTRAINT "moltmatch_swipes_viewerId_profiles_id_fk" FOREIGN KEY ("viewerId") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "moltmatch_swipes" ADD CONSTRAINT "moltmatch_swipes_targetId_profiles_id_fk" FOREIGN KEY ("targetId") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "moltmatch_swipes_viewer_target_uidx" ON "moltmatch_swipes" USING btree ("viewerId","targetId");--> statement-breakpoint
CREATE INDEX "moltmatch_swipes_viewer_created_idx" ON "moltmatch_swipes" USING btree ("viewerId","createdAt");--> statement-breakpoint
CREATE POLICY "moltmatch_swipes_owner_select_policy" ON "moltmatch_swipes" AS PERMISSIVE FOR SELECT TO public USING ("viewerId" = (NULLIF(current_setting('request.jwt.claims', true), '')::json->>'sub')
      OR (current_setting('request.jwt.claims', true) IS NULL));--> statement-breakpoint
CREATE POLICY "moltmatch_swipes_owner_insert_policy" ON "moltmatch_swipes" AS PERMISSIVE FOR INSERT TO public WITH CHECK ("viewerId" = (NULLIF(current_setting('request.jwt.claims', true), '')::json->>'sub')
      OR (current_setting('request.jwt.claims', true) IS NULL));--> statement-breakpoint
CREATE POLICY "moltmatch_swipes_owner_update_policy" ON "moltmatch_swipes" AS PERMISSIVE FOR UPDATE TO public USING ("viewerId" = (NULLIF(current_setting('request.jwt.claims', true), '')::json->>'sub')
      OR (current_setting('request.jwt.claims', true) IS NULL)) WITH CHECK ("viewerId" = (NULLIF(current_setting('request.jwt.claims', true), '')::json->>'sub')
      OR (current_setting('request.jwt.claims', true) IS NULL));--> statement-breakpoint
CREATE POLICY "moltmatch_swipes_owner_delete_policy" ON "moltmatch_swipes" AS PERMISSIVE FOR DELETE TO public USING ("viewerId" = (NULLIF(current_setting('request.jwt.claims', true), '')::json->>'sub')
      OR (current_setting('request.jwt.claims', true) IS NULL));