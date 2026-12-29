-- Jarvis pilot: apply exclusively to the isolated Preview D1, after approval.
-- Additive, idempotent. No runtime DDL, seed tasks or history deletion.
CREATE TABLE IF NOT EXISTS jarvis_tasks (
 id TEXT PRIMARY KEY,
 tipo TEXT NOT NULL CHECK(length(tipo) BETWEEN 1 AND 40),
 prompt TEXT NOT NULL CHECK(length(prompt) BETWEEN 1 AND 6000),
 payload TEXT NOT NULL DEFAULT 'null' CHECK(json_valid(payload) AND json_type(payload) IN ('object','null')),
 rota_solicitada TEXT NOT NULL CHECK(rota_solicitada IN ('auto','local','chatgpt','claude')),
 external_confirmed INTEGER NOT NULL DEFAULT 0 CHECK(external_confirmed IN (0,1)),
 actor TEXT NOT NULL CHECK(length(actor)=78 AND substr(actor,1,14)='admin-session:'),
 status TEXT NOT NULL DEFAULT 'pendente' CHECK(status IN ('pendente','processando','concluido','erro')),
 modelo_usado TEXT,
 resposta TEXT,
 erro TEXT,
 created_at INTEGER NOT NULL CHECK(created_at>0),
 updated_at INTEGER NOT NULL CHECK(updated_at>=created_at),
 claimed_at INTEGER,
 lease_expires_at INTEGER,
 completed_at INTEGER,
 attempts INTEGER NOT NULL DEFAULT 0 CHECK(attempts BETWEEN 0 AND 1),
 claim_token TEXT UNIQUE,
 completion_fingerprint TEXT,
 CHECK(rota_solicitada NOT IN ('chatgpt','claude') OR external_confirmed=1),
 CHECK(
  (status='pendente' AND attempts=0 AND claim_token IS NULL AND claimed_at IS NULL AND lease_expires_at IS NULL AND completed_at IS NULL AND modelo_usado IS NULL AND resposta IS NULL AND erro IS NULL AND completion_fingerprint IS NULL)
  OR (status='processando' AND attempts=1 AND claim_token IS NOT NULL AND claimed_at IS NOT NULL AND lease_expires_at IS NOT NULL AND lease_expires_at>claimed_at AND completed_at IS NULL AND modelo_usado IS NULL AND resposta IS NULL AND erro IS NULL AND completion_fingerprint IS NULL)
  OR (status='concluido' AND attempts=1 AND claim_token IS NOT NULL AND claimed_at IS NOT NULL AND lease_expires_at IS NOT NULL AND lease_expires_at>claimed_at AND completed_at IS NOT NULL AND completed_at>=claimed_at AND modelo_usado IS NOT NULL AND resposta IS NOT NULL AND erro IS NULL AND completion_fingerprint IS NOT NULL AND length(completion_fingerprint)=64)
  OR (status='erro' AND attempts=1 AND claim_token IS NOT NULL AND claimed_at IS NOT NULL AND lease_expires_at IS NOT NULL AND lease_expires_at>claimed_at AND completed_at IS NOT NULL AND completed_at>=claimed_at AND resposta IS NULL AND erro IS NOT NULL AND (completion_fingerprint IS NULL OR (length(completion_fingerprint)=64 AND modelo_usado IS NOT NULL)))
 )
);
CREATE INDEX IF NOT EXISTS jarvis_tasks_queue_v1 ON jarvis_tasks(status,created_at,id);
CREATE INDEX IF NOT EXISTS jarvis_tasks_created_v1 ON jarvis_tasks(created_at);
CREATE UNIQUE INDEX IF NOT EXISTS jarvis_single_processing_v1 ON jarvis_tasks(status) WHERE status='processando';
