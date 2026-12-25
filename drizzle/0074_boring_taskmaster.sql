DROP TABLE IF EXISTS "user_avatars" CASCADE;--> statement-breakpoint
ALTER TABLE "blog_posts" DROP COLUMN IF EXISTS "views";--> statement-breakpoint
ALTER TABLE "blog_posts" DROP COLUMN IF EXISTS "likes";
