# Finance service

Serves school fee structures, payment transaction records, refund/reversal subsets, and reconciliation results. All endpoints enforce school/geographic scope in SQL. Fee-structure reads require `finance.summary.read`; transaction reads require `finance.transactions.read`; reconciliation reads require `finance.reconciliation.read`.

Routes through the API gateway:

- `GET /v1/admin/finance/fee-structures`
- `GET /v1/admin/finance/transactions`
- `GET /v1/admin/finance/refunds`
- `GET /v1/admin/finance/reversals`
- `GET /v1/admin/finance/reconciliation`

Each route accepts optional `schoolId`, `from`, and `to` filters plus bounded pagination. Financial writes/reconciliation execution are not exposed until the approved EduCBE/provider transaction contract is available.
