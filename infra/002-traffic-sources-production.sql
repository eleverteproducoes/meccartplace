-- Target exclusively meccartplace-traffic; only after explicit production approval. Old aggregate table is unchanged.
CREATE TABLE IF NOT EXISTS traffic_by_source (
  minute INTEGER NOT NULL,
  event TEXT NOT NULL,
  src TEXT NOT NULL CHECK (src IN ('whatsapp','ig_reels','ig_stories','bio','guia','vitrine','direto')),
  total INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (minute,event,src)
);
