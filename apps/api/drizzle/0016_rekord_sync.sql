ALTER TABLE "personal_record" ADD COLUMN "created_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "personal_record" ADD COLUMN "updated_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "personal_record" ADD COLUMN "deleted_at" timestamp with time zone;--> statement-breakpoint
CREATE TRIGGER personal_record_sync BEFORE INSERT OR UPDATE ON "personal_record"
  FOR EACH ROW EXECUTE FUNCTION app.touch_sync();
