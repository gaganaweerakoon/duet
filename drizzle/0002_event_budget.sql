ALTER TABLE d3_pair ADD COLUMN event_count INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE d3_pair ADD COLUMN event_bytes INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
UPDATE d3_pair SET
 event_count=(SELECT count(*) FROM d3_event WHERE pair_id=d3_pair.id),
 event_bytes=(SELECT coalesce(sum(length(body)),0) FROM d3_event WHERE pair_id=d3_pair.id);
--> statement-breakpoint
CREATE TRIGGER d3_tally AFTER INSERT ON d3_event
BEGIN
 UPDATE d3_pair SET event_count=event_count+1,event_bytes=event_bytes+length(NEW.body) WHERE id=NEW.pair_id;
END;
--> statement-breakpoint
CREATE TRIGGER d3_forget AFTER DELETE ON d3_event
BEGIN
 UPDATE d3_pair SET event_count=event_count-1,event_bytes=event_bytes-length(OLD.body) WHERE id=OLD.pair_id;
END;
