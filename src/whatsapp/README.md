# Owner WhatsApp UI

The Owner settings page supports QR-linked connections and connection health for the currently selected branch, only for Laundry, Toko/Retail, Restoran/Kafe, Salon/Barbershop, and Jasa/Layanan workspaces. Cafe uses the `restaurant` business type; barber uses `salon`. A branch can hold up to two connections.

The backend enforces the same business-type restriction. Existing manual share links (for example, opening WhatsApp with a prepared message) are separate and unchanged. Inbox conversations, unread counts, message history, and reply composition are planned but not implemented. Do not store Evolution API keys, webhook tokens, or WhatsApp session credentials in localStorage or frontend environment variables. QR codes are temporary and fetched from the authenticated backend.
