-- Expand-only: a dedicated business-timeline event for an invoice that was
-- issued but could not be emailed to the customer (distinct from
-- INVOICE_GENERATION_FAILED, which means the invoice itself never came into
-- being). Additive enum value, so an older running revision keeps serving.
ALTER TYPE "BusinessEventType" ADD VALUE IF NOT EXISTS 'INVOICE_SEND_FAILED';
