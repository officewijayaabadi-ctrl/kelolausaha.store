# WhatsApp connection module

This module is designed for the existing Express + PostgreSQL application. Tenant scope is `company_id` and the individual store scope is `branch_id` (`business_branches`). The first provider is Evolution API using QR-linked WhatsApp Web sessions.

## Implemented

- Owner-only branch connection settings and temporary QR display.
- Access limited to Laundry, Retail, Restaurant/Cafe, Salon/Barbershop, and Services business types in both the UI and API.
- Authenticated instance creation, status checks, and removal.
- Evolution API client with a server-only API key.
- A PostgreSQL trigger limiting each branch to two non-deleted instances.

## Database

Migration `036_whatsapp_inbox.sql` creates connection records and the planned inbox/outbox tables. Evolution API owns WhatsApp session data; do not save raw WhatsApp credentials or QR images in PostgreSQL. Deleted instances are soft-deleted so existing conversation history can remain intact.

## Environment

- `EVOLUTION_API_URL` — private/internal Evolution API base URL.
- `EVOLUTION_API_KEY` — server-only global API key.

Never expose these values to Vite/browser variables. Restrict Evolution API and n8n admin interfaces to private network/VPN or an allowlisted admin path.

## API

- `GET /api/whatsapp/instances`
- `POST /api/whatsapp/instances` — create a connection for an active branch.
- `GET /api/whatsapp/instances/:instanceId/qr?branchId=...` — return a non-cacheable QR to the owner.
- `GET /api/whatsapp/instances/:instanceId/status?branchId=...`
- `DELETE /api/whatsapp/instances/:instanceId` — remove the provider session and soft-delete the record.

Every endpoint derives company and user identity from authentication. A branch ID supplied by the UI is checked against the authenticated owner's company. The inbox, webhooks, message sending, and receipt automation are not implemented yet.

## Provider note

QR-based WhatsApp Web through Evolution API is unofficial and may disconnect or lead to account restrictions. The UI warns owners; QR images are returned with `Cache-Control: no-store` and are not persisted. Keep the provider adapter boundary so the official Meta Cloud API can be added later.
