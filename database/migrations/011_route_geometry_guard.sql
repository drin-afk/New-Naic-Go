ALTER TABLE route_paths ADD CONSTRAINT chk_route_segment_objects CHECK (
 CASE WHEN jsonb_typeof(segments) = 'array' THEN
   jsonb_array_length(segments) <= 12 AND NOT jsonb_path_exists(segments, '$[*] ? (@.type() != "object")')
 ELSE false END
);
