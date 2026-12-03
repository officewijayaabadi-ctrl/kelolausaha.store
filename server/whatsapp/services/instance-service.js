import { randomBytes, randomUUID, createHash } from 'node:crypto';

const hashToken = (value) => createHash('sha256').update(value).digest('hex');

/** Creates the application-side instance record. Provider calls should happen
 * after the row is committed; reconcile failures by marking status=error. */
export async function createWhatsAppInstance({ pool, companyId, branchId, userId }) {
  const instanceName = `ku_${randomUUID().replaceAll('-', '')}`;
  const webhookToken = randomBytes(32).toString('base64url');
  const result = await pool.query(
    `INSERT INTO whatsapp_instances
       (company_id, branch_id, instance_name, webhook_secret_hash, created_by, status)
     VALUES ($1, $2, $3, $4, $5, 'creating')
     RETURNING id, company_id, branch_id, instance_name, status, created_at`,
    [companyId, branchId, instanceName, hashToken(webhookToken), userId],
  );
  return { instance: result.rows[0], webhookToken };
}

export { hashToken as hashWebhookToken };
