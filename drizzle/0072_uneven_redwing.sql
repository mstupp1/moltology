CREATE INDEX "academy_lessons_course_sort_idx" ON "academy_lessons" USING btree ("courseId","sortOrder");--> statement-breakpoint
CREATE INDEX "ai_threads_user_updated_idx" ON "ai_threads" USING btree ("userId","updatedAt");--> statement-breakpoint
CREATE INDEX "arcade_runs_game_user_score_idx" ON "arcade_runs" USING btree ("game","userId","score");--> statement-breakpoint
CREATE INDEX "forum_posts_user_id_idx" ON "forum_posts" USING btree ("userId");--> statement-breakpoint
CREATE INDEX "forum_votes_user_id_idx" ON "forum_votes" USING btree ("userId");--> statement-breakpoint
CREATE INDEX "friend_requests_recipient_status_idx" ON "friend_requests" USING btree ("recipientId","status");--> statement-breakpoint
CREATE INDEX "friend_requests_sender_status_idx" ON "friend_requests" USING btree ("senderId","status");--> statement-breakpoint
CREATE INDEX "friendships_user_b_idx" ON "friendships" USING btree ("userBId");--> statement-breakpoint
CREATE INDEX "notifications_user_created_idx" ON "notifications" USING btree ("userId","createdAt");--> statement-breakpoint
CREATE INDEX "profiles_xp_created_idx" ON "profiles" USING btree ("xp","createdAt","id");--> statement-breakpoint
CREATE INDEX "profiles_stage_xp_idx" ON "profiles" USING btree ("stage","xp");--> statement-breakpoint
CREATE INDEX "xp_transactions_created_at_idx" ON "xp_transactions" USING btree ("createdAt");--> statement-breakpoint
CREATE INDEX "xp_transactions_user_source_created_idx" ON "xp_transactions" USING btree ("userId","source","createdAt");