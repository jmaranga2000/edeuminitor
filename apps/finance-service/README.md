# Finance service

Serves school fee structures, payment transaction records, refund/reversal subsets, finance summaries, and reconciliation reads from MongoDB. Government endpoints enforce school/geographic scope from the signed principal. Fee-structure and summary reads require `finance.summary.read`; transaction reads require `finance.transactions.read`; reconciliation reads require `finance.reconciliation.read`. Machine ingestion writes validate the integration scope and persist an immutable source record plus its idempotency receipt and event outbox entry transactionally.

Routes through the API gateway:

- `GET /v1/admin/finance/fee-structures`
- `GET /v1/admin/finance/transactions`
- `GET /v1/admin/finance/refunds`
- `GET /v1/admin/finance/reversals`
- `GET /v1/admin/finance/summaries`
- `GET /v1/admin/finance/reconciliation`

Machine-client ingestion is exposed through the API gateway at `POST /v1/ingestion/fee-structures`, `POST /v1/ingestion/finance/transactions`, and `POST /v1/ingestion/finance/summaries`.

Read routes accept supported date/school filters and bounded pagination. Reconciliation execution and manual resolution remain unimplemented pending approved comparison mappings and reviewer workflows.
