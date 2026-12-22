CREATE TABLE IF NOT EXISTS d3_pair (
 id TEXT PRIMARY KEY,
 creator TEXT NOT NULL UNIQUE,
 member TEXT UNIQUE,
 ticket TEXT NOT NULL UNIQUE,
 first_name TEXT NOT NULL,
 second_name TEXT,
 deadline INTEGER NOT NULL,
 seen_a INTEGER NOT NULL DEFAULT 0,
 seen_b INTEGER NOT NULL DEFAULT 0,
 seq INTEGER NOT NULL DEFAULT 0
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS d3_expire ON d3_pair(deadline) WHERE member IS NULL;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS d3_revoked (
 id TEXT PRIMARY KEY,
 until_ms INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS d3_limit (
 bucket TEXT PRIMARY KEY,
 until_ms INTEGER NOT NULL,
 hits INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS d3_limit_expiry ON d3_limit(until_ms);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS d3_event (
 pair_id TEXT NOT NULL REFERENCES d3_pair(id) ON DELETE CASCADE,
 seq INTEGER NOT NULL,
 id TEXT NOT NULL,
 side INTEGER NOT NULL,
 at INTEGER NOT NULL,
 ttl INTEGER NOT NULL,
 expires INTEGER NOT NULL,
 body TEXT NOT NULL,
 PRIMARY KEY(pair_id,seq),
 UNIQUE(pair_id,id)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS d3_event_expiry ON d3_event(expires);
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS d3_advance AFTER INSERT ON d3_event
BEGIN
 UPDATE d3_pair SET seq=NEW.seq WHERE id=NEW.pair_id;
END;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS d3_file (
 pair_id TEXT NOT NULL REFERENCES d3_pair(id) ON DELETE CASCADE,
 id TEXT NOT NULL,
 side INTEGER NOT NULL,
 bytes INTEGER NOT NULL,
 mime TEXT NOT NULL,
 expires INTEGER NOT NULL,
 complete INTEGER NOT NULL DEFAULT 0,
 PRIMARY KEY(pair_id,id)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS d3_file_expiry ON d3_file(expires);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS d3_chunk (
 pair_id TEXT NOT NULL,
 file_id TEXT NOT NULL,
 part INTEGER NOT NULL,
 body TEXT NOT NULL,
 PRIMARY KEY(pair_id,file_id,part),
 FOREIGN KEY(pair_id,file_id) REFERENCES d3_file(pair_id,id) ON DELETE CASCADE
);
