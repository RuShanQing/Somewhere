-- DropCheckConstraint
ALTER TABLE "reports" DROP CONSTRAINT "reports_status_resolution_check";

-- AddCheckConstraint
ALTER TABLE "reports" ADD CONSTRAINT "reports_status_resolution_check" CHECK (
    (
        "status" = 'OPEN'
        AND "open_key" IS NOT NULL
        AND "resolved_at" IS NULL
        AND "resolution_action" IS NULL
    )
    OR (
        "status" = 'DISMISSED'
        AND "open_key" IS NULL
        AND "resolved_at" IS NOT NULL
        AND "resolution_action" = 'DISMISS'
    )
    OR (
        "status" = 'ACTIONED'
        AND "open_key" IS NULL
        AND "resolved_at" IS NOT NULL
        AND "resolution_action" IN ('REMOVE_STORY', 'RESTRICT_POSTCARD')
    )
);
