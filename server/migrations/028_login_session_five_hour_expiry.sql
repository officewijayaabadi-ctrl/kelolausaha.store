UPDATE sessions
SET expires_at = created_at + interval '5 hours'
WHERE expires_at > created_at + interval '5 hours';
