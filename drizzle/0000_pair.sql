CREATE TABLE duet_pair (
 creator TEXT PRIMARY KEY,
 invite TEXT NOT NULL UNIQUE,
 joiner TEXT NOT NULL UNIQUE,
 expires INTEGER NOT NULL,
 next_poll INTEGER NOT NULL DEFAULT 0,
 offer TEXT NOT NULL,
 session_id TEXT NOT NULL,
 wrapped TEXT NOT NULL,
 claimed INTEGER NOT NULL DEFAULT 0,
 answer TEXT
);
--> statement-breakpoint
CREATE TABLE duet_quota (
 bucket TEXT PRIMARY KEY,
 expires INTEGER NOT NULL,
 hits INTEGER NOT NULL,
 creates INTEGER NOT NULL
);
