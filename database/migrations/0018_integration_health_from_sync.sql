CREATE FUNCTION integrations.refresh_health_from_sync_log() RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.completed_at IS NOT NULL THEN
    UPDATE integrations.school_integrations
    SET health_status = CASE NEW.status
          WHEN 'SUCCEEDED' THEN 'HEALTHY'
          WHEN 'PARTIAL' THEN 'DEGRADED'
          WHEN 'FAILED' THEN 'UNHEALTHY'
          WHEN 'CANCELLED' THEN 'DEGRADED'
          ELSE health_status
        END,
        health_error_summary = CASE
          WHEN NEW.status IN ('FAILED', 'PARTIAL') THEN left(coalesce(NEW.error_summary, NEW.error_code, 'Integration sync reported an issue.'), 500)
          WHEN NEW.status = 'SUCCEEDED' THEN NULL
          ELSE health_error_summary
        END,
        last_health_checked_at = NEW.completed_at,
        updated_at = now()
    WHERE id = NEW.integration_id;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER sync_logs_refresh_integration_health
AFTER INSERT OR UPDATE OF status, completed_at ON integrations.sync_logs
FOR EACH ROW EXECUTE FUNCTION integrations.refresh_health_from_sync_log();

