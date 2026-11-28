-- Additive SQLite migration: mirror all 32 missing indexes (6 from 0001 PG + 26 hot composite indexes from 0002 PG)
-- Ensures 100% SQLite <-> PostgreSQL migration index parity across environments

-- 6 schema indexes present in PG 0001 & Prisma models
CREATE INDEX IF NOT EXISTS "leads_is_spam_spam_ads_exclusion_status_idx" ON "leads"("is_spam", "spam_ads_exclusion_status");
CREATE INDEX IF NOT EXISTS "marketing_tracking_is_unknown_campaign_tracked_at_idx" ON "marketing_tracking"("is_unknown_campaign", "tracked_at");
CREATE INDEX IF NOT EXISTS "platform_daily_metrics_platform_grain_metric_date_idx" ON "platform_daily_metrics"("platform", "grain", "metric_date");
CREATE INDEX IF NOT EXISTS "platform_daily_metrics_campaign_id_grain_idx" ON "platform_daily_metrics"("campaign_id", "grain");
CREATE INDEX IF NOT EXISTS "design_requests_assigned_designer_id_idx" ON "design_requests"("assigned_designer_id");
CREATE INDEX IF NOT EXISTS "design_requests_requested_by_sales_id_idx" ON "design_requests"("requested_by_sales_id");

-- 26 hot composite indexes mirroring PG 0002
CREATE INDEX IF NOT EXISTS "leads_is_spam_created_at_id_idx" ON "leads"("is_spam", "created_at", "id");
CREATE INDEX IF NOT EXISTS "leads_assigned_sales_id_created_at_idx" ON "leads"("assigned_sales_id", "created_at");
CREATE INDEX IF NOT EXISTS "leads_created_by_user_id_idx" ON "leads"("created_by_user_id");
CREATE INDEX IF NOT EXISTS "leads_source_website_created_at_idx" ON "leads"("source_website", "created_at");
CREATE INDEX IF NOT EXISTS "leads_received_at_is_spam_idx" ON "leads"("received_at", "is_spam");
CREATE INDEX IF NOT EXISTS "leads_first_quote_sent_at_is_spam_idx" ON "leads"("first_quote_sent_at", "is_spam");
CREATE INDEX IF NOT EXISTS "leads_pipeline_status_is_spam_closed_at_idx" ON "leads"("pipeline_status", "is_spam", "closed_at");
CREATE INDEX IF NOT EXISTS "leads_pipeline_status_is_spam_quote_responded_first_quote_idx" ON "leads"("pipeline_status", "is_spam", "quote_responded_at", "first_quote_sent_at");
CREATE INDEX IF NOT EXISTS "leads_contact_channel_created_at_idx" ON "leads"("contact_channel", "created_at");
CREATE INDEX IF NOT EXISTS "lead_activities_action_type_created_at_idx" ON "lead_activities"("action_type", "created_at");
CREATE INDEX IF NOT EXISTS "lead_activities_lead_id_action_type_idx" ON "lead_activities"("lead_id", "action_type");

CREATE INDEX IF NOT EXISTS "marketing_tracking_external_submission_id_idx" ON "marketing_tracking"("external_submission_id");
CREATE INDEX IF NOT EXISTS "marketing_tracking_intake_source_provider_idx" ON "marketing_tracking"("intake_source_provider");
CREATE INDEX IF NOT EXISTS "platform_daily_metrics_platform_grain_acct_date_idx" ON "platform_daily_metrics"("platform", "grain", "account_property_id", "metric_date");
CREATE INDEX IF NOT EXISTS "platform_daily_metrics_platform_acct_grain_clicks_idx" ON "platform_daily_metrics"("platform", "account_property_id", "grain", "clicks");
CREATE INDEX IF NOT EXISTS "platform_sync_logs_started_at_idx" ON "platform_sync_logs"("started_at");
CREATE INDEX IF NOT EXISTS "platform_sync_logs_status_completed_at_idx" ON "platform_sync_logs"("status", "completed_at");
CREATE INDEX IF NOT EXISTS "platform_sync_logs_platform_started_at_idx" ON "platform_sync_logs"("platform", "started_at");
CREATE INDEX IF NOT EXISTS "platform_sync_logs_run_type_completed_at_idx" ON "platform_sync_logs"("run_type", "completed_at");

CREATE INDEX IF NOT EXISTS "seo_articles_created_at_idx" ON "seo_articles"("created_at");
CREATE INDEX IF NOT EXISTS "seo_articles_updated_at_idx" ON "seo_articles"("updated_at");

CREATE INDEX IF NOT EXISTS "design_requests_created_at_idx" ON "design_requests"("created_at");

CREATE INDEX IF NOT EXISTS "notifications_user_id_created_at_idx" ON "notifications"("user_id", "created_at");
CREATE INDEX IF NOT EXISTS "notifications_user_id_is_read_category_title_idx" ON "notifications"("user_id", "is_read", "category", "title");
CREATE INDEX IF NOT EXISTS "audit_logs_target_type_created_at_idx" ON "audit_logs"("target_type", "created_at");
CREATE INDEX IF NOT EXISTS "audit_logs_target_type_actor_created_at_idx" ON "audit_logs"("target_type", "actor_user_id", "created_at");
