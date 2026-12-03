-- WhatsApp QR sessions and shared inbox, scoped to an existing business branch.
-- Evolution API owns the WhatsApp Web auth/session files; this database stores
-- only provider identifiers and application metadata, never raw session keys.

CREATE TABLE IF NOT EXISTS whatsapp_instances (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  branch_id UUID NOT NULL,
  provider TEXT NOT NULL DEFAULT 'evolution' CHECK (provider IN ('evolution')),
  instance_name TEXT NOT NULL UNIQUE,
  phone_number TEXT,
  display_name TEXT,
  status TEXT NOT NULL DEFAULT 'disconnected'
    CHECK (status IN ('creating', 'qr_pending', 'connecting', 'connected', 'disconnected', 'error')),
  is_default BOOLEAN NOT NULL DEFAULT false,
  webhook_secret_hash TEXT NOT NULL,
  last_connected_at TIMESTAMPTZ,
  last_seen_at TIMESTAMPTZ,
  last_error TEXT,
  created_by UUID,
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  FOREIGN KEY (branch_id, company_id) REFERENCES business_branches(id, company_id),
  FOREIGN KEY (created_by, company_id) REFERENCES users(id, company_id),
  UNIQUE (id, company_id, branch_id)
);
CREATE INDEX IF NOT EXISTS whatsapp_instances_branch_status_idx
  ON whatsapp_instances(company_id, branch_id, status);
CREATE UNIQUE INDEX IF NOT EXISTS whatsapp_instances_one_default_per_branch_idx
  ON whatsapp_instances(company_id, branch_id) WHERE is_default = true AND deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS whatsapp_instances_active_branch_idx
  ON whatsapp_instances(company_id, branch_id) WHERE deleted_at IS NULL;

-- Enforce the agreed maximum of two connected/configured numbers per store.
CREATE OR REPLACE FUNCTION enforce_whatsapp_instance_limit()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE current_count INTEGER;
BEGIN
  IF NEW.deleted_at IS NOT NULL THEN
    RETURN NEW;
  END IF;
  PERFORM 1 FROM business_branches
   WHERE id = NEW.branch_id AND company_id = NEW.company_id FOR UPDATE;
  SELECT count(*) INTO current_count
    FROM whatsapp_instances
   WHERE company_id = NEW.company_id AND branch_id = NEW.branch_id
     AND deleted_at IS NULL
     AND id IS DISTINCT FROM NEW.id;
  IF current_count >= 2 THEN
    RAISE EXCEPTION 'Maksimal 2 nomor WhatsApp untuk setiap cabang.'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS whatsapp_instances_limit_trigger ON whatsapp_instances;
CREATE TRIGGER whatsapp_instances_limit_trigger
  BEFORE INSERT OR UPDATE OF company_id, branch_id, deleted_at ON whatsapp_instances
  FOR EACH ROW EXECUTE FUNCTION enforce_whatsapp_instance_limit();

CREATE TABLE IF NOT EXISTS whatsapp_contacts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  branch_id UUID NOT NULL,
  phone_number TEXT NOT NULL,
  display_name TEXT,
  profile_picture_url TEXT,
  opted_in_at TIMESTAMPTZ,
  opted_out_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  FOREIGN KEY (branch_id, company_id) REFERENCES business_branches(id, company_id),
  UNIQUE (id, company_id, branch_id),
  UNIQUE (company_id, branch_id, phone_number)
);

CREATE TABLE IF NOT EXISTS whatsapp_conversations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL,
  branch_id UUID NOT NULL,
  contact_id UUID NOT NULL,
  instance_id UUID,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'pending', 'closed')),
  assigned_to UUID,
  unread_count INTEGER NOT NULL DEFAULT 0 CHECK (unread_count >= 0),
  last_message_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  FOREIGN KEY (branch_id, company_id) REFERENCES business_branches(id, company_id),
  FOREIGN KEY (contact_id, company_id, branch_id)
    REFERENCES whatsapp_contacts(id, company_id, branch_id) ON DELETE CASCADE,
  FOREIGN KEY (instance_id, company_id, branch_id)
    REFERENCES whatsapp_instances(id, company_id, branch_id),
  FOREIGN KEY (assigned_to, company_id) REFERENCES users(id, company_id),
  UNIQUE (id, company_id, branch_id)
);
CREATE INDEX IF NOT EXISTS whatsapp_conversations_inbox_idx
  ON whatsapp_conversations(company_id, branch_id, status, last_message_at DESC);

CREATE TABLE IF NOT EXISTS whatsapp_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL,
  branch_id UUID NOT NULL,
  conversation_id UUID NOT NULL,
  instance_id UUID,
  direction TEXT NOT NULL CHECK (direction IN ('inbound', 'outbound', 'system')),
  message_type TEXT NOT NULL DEFAULT 'text'
    CHECK (message_type IN ('text', 'image', 'video', 'audio', 'document', 'location', 'sticker', 'unknown')),
  body TEXT,
  media_url TEXT,
  media_mime_type TEXT,
  media_file_name TEXT,
  provider_message_id TEXT,
  delivery_status TEXT NOT NULL DEFAULT 'received'
    CHECK (delivery_status IN ('queued', 'sent', 'delivered', 'read', 'failed', 'received')),
  error_message TEXT,
  sender_user_id UUID,
  sent_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  FOREIGN KEY (conversation_id, company_id, branch_id)
    REFERENCES whatsapp_conversations(id, company_id, branch_id) ON DELETE CASCADE,
  FOREIGN KEY (instance_id, company_id, branch_id)
    REFERENCES whatsapp_instances(id, company_id, branch_id),
  FOREIGN KEY (sender_user_id, company_id) REFERENCES users(id, company_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS whatsapp_messages_provider_id_idx
  ON whatsapp_messages(instance_id, provider_message_id)
  WHERE provider_message_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS whatsapp_messages_conversation_created_idx
  ON whatsapp_messages(company_id, branch_id, conversation_id, created_at DESC);

CREATE TABLE IF NOT EXISTS whatsapp_webhook_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  instance_id UUID NOT NULL REFERENCES whatsapp_instances(id) ON DELETE CASCADE,
  provider_event_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  payload JSONB NOT NULL,
  processing_status TEXT NOT NULL DEFAULT 'pending'
    CHECK (processing_status IN ('pending', 'processed', 'ignored', 'failed')),
  error_message TEXT,
  received_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  processed_at TIMESTAMPTZ,
  UNIQUE (instance_id, provider_event_id)
);
CREATE INDEX IF NOT EXISTS whatsapp_webhook_events_pending_idx
  ON whatsapp_webhook_events(received_at) WHERE processing_status IN ('pending', 'failed');

CREATE TABLE IF NOT EXISTS whatsapp_outbox (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  branch_id UUID NOT NULL,
  instance_id UUID,
  conversation_id UUID,
  message_id UUID,
  dedupe_key TEXT NOT NULL,
  job_type TEXT NOT NULL CHECK (job_type IN ('send_message', 'send_receipt', 'send_notification')),
  payload JSONB NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'processing', 'sent', 'failed', 'cancelled')),
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  available_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  processed_at TIMESTAMPTZ,
  last_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  FOREIGN KEY (branch_id, company_id) REFERENCES business_branches(id, company_id),
  FOREIGN KEY (instance_id, company_id, branch_id)
    REFERENCES whatsapp_instances(id, company_id, branch_id),
  FOREIGN KEY (conversation_id, company_id, branch_id)
    REFERENCES whatsapp_conversations(id, company_id, branch_id),
  FOREIGN KEY (message_id) REFERENCES whatsapp_messages(id) ON DELETE SET NULL,
  UNIQUE (company_id, branch_id, dedupe_key)
);
CREATE INDEX IF NOT EXISTS whatsapp_outbox_ready_idx
  ON whatsapp_outbox(status, available_at) WHERE status IN ('pending', 'failed');
