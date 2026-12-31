-- CreateIndex
CREATE INDEX "auth_rate_limits_lastRequest_idx" ON "auth_rate_limits"("lastRequest");

-- CreateIndex
CREATE INDEX "events_status_startDate_idx" ON "events"("status", "startDate");

-- CreateIndex
CREATE INDEX "newsletter_deliveries_state_createdAt_idx" ON "newsletter_deliveries"("state", "createdAt");

-- CreateIndex
CREATE INDEX "newsletter_subscribers_status_createdAt_idx" ON "newsletter_subscribers"("status", "createdAt");

-- CreateIndex
CREATE INDEX "sessions_expiresAt_idx" ON "sessions"("expiresAt");

-- CreateIndex
CREATE INDEX "verifications_expiresAt_idx" ON "verifications"("expiresAt");
