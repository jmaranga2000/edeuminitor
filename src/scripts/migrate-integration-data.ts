import "./load-env.js";
import {
  AuditLogModel,
  IntegrationCredentialRotationModel,
  IntegrationDataQualityIssueModel,
  SchoolIntegrationModel,
  SyncLogModel,
  WebhookDeliveryAttemptModel,
  WebhookEndpointModel,
  closeMongo,
  connectMongo,
  createDatabasePool,
  ensureMongoIndexes,
} from "../shared/database/index.js";

const BATCH_SIZE = 500;
type DbRow = Record<string, unknown>;
type PgPool = ReturnType<typeof createDatabasePool>;

function date(value: unknown): Date | null { return value instanceof Date ? value : typeof value === "string" ? new Date(value) : null; }
function asString(value: unknown, fallback = ""): string { return typeof value === "string" ? value : value == null ? fallback : String(value); }
function asNullableString(value: unknown): string | null { return value == null ? null : asString(value); }

async function copyBatches(
  pool: PgPool,
  selectPage: (cursor: string) => Promise<DbRow[]>,
  migrate: (row: DbRow) => Promise<void>,
): Promise<number> {
  let cursor = "00000000-0000-0000-0000-000000000000";
  let count = 0;
  while (true) {
    const rows = await selectPage(cursor);
    if (!rows.length) return count;
    for (const row of rows) { await migrate(row); count += 1; }
    cursor = asString(rows[rows.length - 1]?.id, cursor);
  }
}

async function migrateIntegrationData(): Promise<void> {
  if (process.env.CONFIRM_EDUMONITOR_INTEGRATION_MIGRATION !== "YES") {
    throw new Error("Set CONFIRM_EDUMONITOR_INTEGRATION_MIGRATION=YES after taking backups and reviewing the cutover steps.");
  }
  const pool = createDatabasePool({ applicationName: "edumonitor-integration-data-migration" });
  await connectMongo("edumonitor-integration-data-migration");
  try {
    await ensureMongoIndexes();
    const integrationResult = await pool.query<DbRow>(
      "SELECT i.id, i.school_id AS \"schoolId\", s.name AS \"schoolName\", " +
        "s.county_id AS \"countyId\", s.sub_county_id AS \"subCountyId\", s.ward_id AS \"wardId\", " +
        "s.status AS \"schoolStatus\", s.approval_status AS \"approvalStatus\", i.system_code AS \"systemCode\", " +
        "i.client_id AS \"clientId\", i.credential_hash AS \"credentialHash\", i.credential_key_id AS \"credentialKeyId\", " +
        "i.status, i.scopes, i.approved_by AS \"approvedBy\", i.approved_at AS \"approvedAt\", " +
        "i.last_authenticated_at AS \"lastAuthenticatedAt\", i.last_health_checked_at AS \"lastHealthCheckedAt\", " +
        "i.health_status AS \"healthStatus\", i.health_error_summary AS \"healthErrorSummary\", " +
        "i.created_at AS \"createdAt\", i.updated_at AS \"updatedAt\" " +
        "FROM integrations.school_integrations i JOIN registry.schools s ON s.id = i.school_id ORDER BY i.id",
    );
    for (const raw of integrationResult.rows) {
      await SchoolIntegrationModel.updateOne({ _id: asString(raw.id) }, { $setOnInsert: {
        _id: asString(raw.id), schoolId: asString(raw.schoolId), schoolName: asString(raw.schoolName),
        schoolScope: { countyId: asString(raw.countyId), subCountyId: asString(raw.subCountyId), wardId: asString(raw.wardId) },
        schoolStatus: asString(raw.schoolStatus), approvalStatus: asString(raw.approvalStatus), systemCode: asString(raw.systemCode),
        clientId: asString(raw.clientId), credentialHash: asString(raw.credentialHash), credentialKeyId: asNullableString(raw.credentialKeyId),
        status: asString(raw.status), scopes: Array.isArray(raw.scopes) ? raw.scopes : [], approvedBy: asNullableString(raw.approvedBy),
        approvedAt: date(raw.approvedAt), lastAuthenticatedAt: date(raw.lastAuthenticatedAt), lastHealthCheckedAt: date(raw.lastHealthCheckedAt),
        healthStatus: asString(raw.healthStatus, "UNKNOWN"), healthErrorSummary: asNullableString(raw.healthErrorSummary),
        createdAt: date(raw.createdAt) ?? new Date(), updatedAt: date(raw.updatedAt) ?? new Date(),
      } }, { upsert: true, timestamps: false }).exec();
    }

    const integrationIds = integrationResult.rows.map((row) => asString(row.id));
    let rotationCount = 0;
    let webhookCount = 0;
    let qualityCount = 0;
    let webhookAttemptCount = 0;
    let syncCount = 0;
    if (integrationIds.length) {
      const rotations = await pool.query<DbRow>(
        "SELECT id, integration_id AS \"integrationId\", previous_key_id AS \"previousKeyId\", " +
          "new_key_id AS \"newKeyId\", rotated_by AS \"rotatedBy\", rotated_at AS \"rotatedAt\", reason " +
          "FROM integrations.integration_credential_rotations WHERE integration_id = ANY($1::uuid[]) ORDER BY id",
        [integrationIds],
      );
      rotationCount = rotations.rows.length;
      for (const raw of rotations.rows) await IntegrationCredentialRotationModel.updateOne({ _id: asString(raw.id) }, { $setOnInsert: {
        _id: asString(raw.id), integrationId: asString(raw.integrationId), previousKeyId: asNullableString(raw.previousKeyId),
        newKeyId: asString(raw.newKeyId), rotatedBy: asString(raw.rotatedBy, "SYSTEM_MIGRATION"), reason: asString(raw.reason),
        createdAt: date(raw.rotatedAt) ?? new Date(), updatedAt: date(raw.rotatedAt) ?? new Date(),
      } }, { upsert: true, timestamps: false }).exec();

      const webhooks = await pool.query<DbRow>(
        "SELECT id, integration_id AS \"integrationId\", endpoint_url AS \"endpointUrl\", " +
          "secret_fingerprint AS \"secretFingerprint\", secret_ciphertext AS \"secretCiphertext\", secret_key_id AS \"secretKeyId\", " +
          "subscribed_events AS \"subscribedEvents\", status, verified_at AS \"verifiedAt\", " +
          "verification_token_hash AS \"verificationTokenHash\", verification_expires_at AS \"verificationExpiresAt\", " +
          "registered_by AS \"registeredBy\", created_at AS \"createdAt\", updated_at AS \"updatedAt\" " +
          "FROM integrations.webhook_endpoints WHERE integration_id = ANY($1::uuid[]) ORDER BY id",
        [integrationIds],
      );
      webhookCount = webhooks.rows.length;
      for (const raw of webhooks.rows) {
        const hasEncryptedSecret = typeof raw.secretCiphertext === "string" && raw.secretCiphertext.length > 0 && typeof raw.secretKeyId === "string" && raw.secretKeyId.length > 0;
        await WebhookEndpointModel.updateOne({ _id: asString(raw.id) }, { $setOnInsert: {
          _id: asString(raw.id), integrationId: asString(raw.integrationId), endpointUrl: asString(raw.endpointUrl),
          secretFingerprint: asString(raw.secretFingerprint), secretCiphertext: hasEncryptedSecret ? raw.secretCiphertext : "ROTATION_REQUIRED",
          secretKeyId: hasEncryptedSecret ? raw.secretKeyId : "ROTATION_REQUIRED", subscribedEvents: Array.isArray(raw.subscribedEvents) ? raw.subscribedEvents : [],
          status: hasEncryptedSecret ? asString(raw.status, "PAUSED") : "PAUSED", verifiedAt: date(raw.verifiedAt),
          verificationTokenHash: asNullableString(raw.verificationTokenHash), verificationExpiresAt: date(raw.verificationExpiresAt),
          registeredBy: asNullableString(raw.registeredBy), createdAt: date(raw.createdAt) ?? new Date(), updatedAt: date(raw.updatedAt) ?? new Date(),
        } }, { upsert: true, timestamps: false }).exec();
      }

      syncCount = await copyBatches(pool,
        async (cursor) => (await pool.query<DbRow>(
          "SELECT id, integration_id AS \"integrationId\", direction, operation, status, started_at AS \"startedAt\", " +
            "completed_at AS \"completedAt\", records_received AS \"recordsReceived\", records_accepted AS \"recordsAccepted\", " +
            "records_rejected AS \"recordsRejected\", correlation_id AS \"correlationId\", error_code AS \"errorCode\", error_summary AS \"errorSummary\" " +
            "FROM integrations.sync_logs WHERE id > $1::uuid AND integration_id = ANY($2::uuid[]) ORDER BY id LIMIT $3",
          [cursor, integrationIds, BATCH_SIZE],
        )).rows,
        async (raw) => { await SyncLogModel.updateOne({ _id: asString(raw.id) }, { $setOnInsert: {
          _id: asString(raw.id), integrationId: asString(raw.integrationId), direction: asString(raw.direction), operation: asString(raw.operation),
          status: asString(raw.status), startedAt: date(raw.startedAt) ?? new Date(), completedAt: date(raw.completedAt),
          recordsReceived: Number(raw.recordsReceived ?? 0), recordsAccepted: Number(raw.recordsAccepted ?? 0), recordsRejected: Number(raw.recordsRejected ?? 0),
          correlationId: asNullableString(raw.correlationId), errorCode: asNullableString(raw.errorCode), errorSummary: asNullableString(raw.errorSummary),
          createdAt: date(raw.startedAt) ?? new Date(), updatedAt: date(raw.completedAt) ?? date(raw.startedAt) ?? new Date(),
        } }, { upsert: true, timestamps: false }).exec(); },
      );

      const quality = await pool.query<DbRow>(
        "SELECT id, integration_id AS \"integrationId\", sync_log_id AS \"syncLogId\", entity_type AS \"entityType\", " +
          "external_record_ref AS \"externalRecordRef\", issue_code AS \"issueCode\", severity, details, status, " +
          "detected_at AS \"detectedAt\", resolved_at AS \"resolvedAt\" FROM integrations.integration_data_quality_issues " +
          "WHERE integration_id = ANY($1::uuid[]) ORDER BY id",
        [integrationIds],
      );
      qualityCount = quality.rows.length;
      for (const raw of quality.rows) await IntegrationDataQualityIssueModel.updateOne({ _id: asString(raw.id) }, { $setOnInsert: {
        _id: asString(raw.id), integrationId: asString(raw.integrationId), syncLogId: asNullableString(raw.syncLogId), entityType: asString(raw.entityType),
        externalRecordRef: asNullableString(raw.externalRecordRef), issueCode: asString(raw.issueCode), severity: asString(raw.severity), details: raw.details ?? {},
        status: asString(raw.status), detectedAt: date(raw.detectedAt) ?? new Date(), resolvedAt: date(raw.resolvedAt),
      } }, { upsert: true, timestamps: false }).exec();

      const attempts = await pool.query<DbRow>(
        "SELECT wda.id, wda.webhook_endpoint_id AS \"webhookEndpointId\", wda.event_outbox_id AS \"eventOutboxId\", " +
          "wda.attempt_number AS \"attemptNumber\", wda.status, wda.http_status AS \"httpStatus\", " +
          "wda.attempted_at AS \"attemptedAt\", wda.completed_at AS \"completedAt\", wda.response_summary AS \"responseSummary\", " +
          "wda.next_attempt_at AS \"nextAttemptAt\" FROM integrations.webhook_delivery_attempts wda " +
          "JOIN integrations.webhook_endpoints we ON we.id = wda.webhook_endpoint_id " +
          "WHERE we.integration_id = ANY($1::uuid[]) ORDER BY wda.id",
        [integrationIds],
      );
      webhookAttemptCount = attempts.rows.length;
      for (const raw of attempts.rows) await WebhookDeliveryAttemptModel.updateOne({ _id: asString(raw.id) }, { $setOnInsert: {
        _id: asString(raw.id), webhookEndpointId: asString(raw.webhookEndpointId), eventOutboxId: asString(raw.eventOutboxId),
        attemptNumber: Number(raw.attemptNumber), status: asString(raw.status), httpStatus: raw.httpStatus == null ? null : Number(raw.httpStatus),
        attemptedAt: date(raw.attemptedAt) ?? new Date(), completedAt: date(raw.completedAt), responseSummary: asNullableString(raw.responseSummary),
        nextAttemptAt: date(raw.nextAttemptAt),
      } }, { upsert: true, timestamps: false }).exec();
    }

    const auditCount = await copyBatches(pool,
      async (cursor) => (await pool.query<DbRow>(
        "SELECT id, occurred_at AS \"occurredAt\", actor_user_id AS \"actorUserId\", actor_client_id AS \"actorClientId\", " +
          "action, resource_type AS \"resourceType\", resource_id AS \"resourceId\", outcome, request_id AS \"requestId\", " +
          "correlation_id AS \"correlationId\", host(source_ip) AS \"sourceIp\", user_agent AS \"userAgent\", details " +
          "FROM audit.audit_logs WHERE id > $1::uuid ORDER BY id LIMIT $2",
        [cursor, BATCH_SIZE],
      )).rows,
      async (raw) => { const createdAt = date(raw.occurredAt) ?? new Date(); await AuditLogModel.updateOne({ _id: asString(raw.id) }, { $setOnInsert: {
        _id: asString(raw.id), actorUserId: asNullableString(raw.actorUserId), actorClientId: asNullableString(raw.actorClientId),
        action: asString(raw.action), resourceType: asString(raw.resourceType), resourceId: asNullableString(raw.resourceId), outcome: asString(raw.outcome),
        requestId: asNullableString(raw.requestId), correlationId: asNullableString(raw.correlationId), sourceIp: asNullableString(raw.sourceIp),
        userAgent: asString(raw.userAgent), details: raw.details ?? {}, createdAt, updatedAt: createdAt,
      } }, { upsert: true, timestamps: false }).exec(); },
    );
    console.info(JSON.stringify({ integrations: integrationResult.rows.length, credentialRotations: rotationCount, webhooks: webhookCount, syncLogs: syncCount, dataQualityIssues: qualityCount, webhookDeliveryAttempts: webhookAttemptCount, auditLogs: auditCount }));
  } finally {
    await Promise.all([closeMongo(), pool.end()]);
  }
}

void migrateIntegrationData().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : "Unknown migration failure.";
  console.error("Integration data migration failed: " + message);
  process.exitCode = 1;
});
