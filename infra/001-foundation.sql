-- Fundação idempotente: preserva dados existentes.
CREATE TABLE IF NOT EXISTS traffic (
  minute INTEGER NOT NULL,
  event TEXT NOT NULL,
  total INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (minute, event)
);
CREATE TABLE IF NOT EXISTS site_versions (
  revision INTEGER PRIMARY KEY,
  content TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS automation_state (
  id INTEGER PRIMARY KEY CHECK(id=1),
  enabled INTEGER NOT NULL DEFAULT 1,
  started INTEGER NOT NULL DEFAULT 0,
  finished INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending',
  offers TEXT NOT NULL DEFAULT '{}'
);
INSERT OR IGNORE INTO automation_state(id) VALUES(1);
