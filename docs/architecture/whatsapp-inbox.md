# KelolaUsaha WhatsApp Inbox — architecture note

## Scope

- Provider: Evolution API (QR login / WhatsApp Web), explicitly not the official Meta Cloud API.
- Isolation: one `company_id` plus `branch_id` for every record and query.
- Limit: two configured WhatsApp instances per branch, enforced by a PostgreSQL trigger.
- Implemented now: Owner-managed branch connections, temporary QR, connection status, and soft removal.
- Planned: inbound inbox, owner/staff replies, automated transaction receipts, and delivery status.
- Launch pricing: free for owners initially; infrastructure is borne by the platform.

## Components

`React Owner settings -> existing Express auth -> WhatsApp connection routes -> PostgreSQL`

`WhatsApp connection routes -> Evolution API -> WhatsApp`

Inbox/webhook processing and message automation are not implemented yet. When added, use an authenticated webhook endpoint, event deduplication, message persistence, and an outbox before Socket.IO notifications or n8n processing.

n8n is orchestration only. PostgreSQL remains the source of truth. All tenant authorization happens in Express; never trust IDs from request bodies as authorization. Use an outbox and idempotency keys so a sale is committed even when WhatsApp is offline.

## Security / operations

- Evolution API and n8n admin interfaces stay private or IP/VPN restricted.
- Store only Evolution instance identifiers in PostgreSQL; Evolution owns encrypted persistent session files.
- Use HTTPS webhooks with per-instance opaque tokens, hashed at rest; reject unknown instance/token pairs.
- Deduplicate provider event IDs and outbound job keys.
- Keep message media in private object/file storage and serve it through authenticated, tenant-scoped endpoints.
- Collect customer opt-in before transactional/promotional notifications; honor opt-out.
- QR-based WhatsApp Web is unofficial and may disconnect or lead to account restrictions. Keep the provider adapter boundary so official Meta Cloud API can be added later.

## Existing project integration note

The current app models workspaces as `companies` and store locations as `business_branches`; `users` are currently tied to one `company_id`. This scaffold scopes WhatsApp to a branch. True one-login-to-many-companies account membership is a separate auth/data-model change and is not silently introduced by this migration.
