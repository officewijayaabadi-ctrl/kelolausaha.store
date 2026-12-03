/** Tenant-scoped inbox queries. Pass IDs only after checking membership in auth middleware. */
export async function listConversations(pool, { companyId, branchId, limit = 50, before }) {
  const safeLimit = Math.min(Math.max(Number(limit) || 50, 1), 100);
  const values = [companyId, branchId, safeLimit];
  const cursorSql = before ? 'AND c.last_message_at < $4' : '';
  if (before) values.push(before);
  const result = await pool.query(
    `SELECT c.id, c.status, c.unread_count, c.last_message_at,
            ct.phone_number, ct.display_name,
            m.body AS last_message, m.direction AS last_direction
       FROM whatsapp_conversations c
       JOIN whatsapp_contacts ct
         ON ct.id = c.contact_id AND ct.company_id = c.company_id AND ct.branch_id = c.branch_id
       LEFT JOIN LATERAL (
         SELECT body, direction FROM whatsapp_messages
          WHERE conversation_id = c.id AND company_id = c.company_id AND branch_id = c.branch_id
          ORDER BY created_at DESC LIMIT 1
       ) m ON true
      WHERE c.company_id = $1 AND c.branch_id = $2 ${cursorSql}
      ORDER BY c.last_message_at DESC NULLS LAST
      LIMIT $3`,
    values,
  );
  return result.rows;
}

export async function listMessages(pool, { companyId, branchId, conversationId, limit = 100 }) {
  const safeLimit = Math.min(Math.max(Number(limit) || 100, 1), 200);
  const result = await pool.query(
    `SELECT id, direction, message_type, body, media_url, delivery_status, sent_at, created_at
       FROM whatsapp_messages
      WHERE company_id = $1 AND branch_id = $2 AND conversation_id = $3
      ORDER BY created_at DESC LIMIT $4`,
    [companyId, branchId, conversationId, safeLimit],
  );
  return result.rows.reverse();
}
