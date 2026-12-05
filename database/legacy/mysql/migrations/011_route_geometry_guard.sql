-- New writes must contain a bounded array of segment objects. Detailed GeoJSON validation remains in the application.
ALTER TABLE route_paths ADD CONSTRAINT chk_route_segment_objects CHECK (
  JSON_TYPE(segments) = 'ARRAY'
  AND JSON_LENGTH(segments) <= 12
  AND (JSON_LENGTH(segments) <= 0 OR JSON_TYPE(JSON_EXTRACT(segments, '$[0]')) = 'OBJECT')
  AND (JSON_LENGTH(segments) <= 1 OR JSON_TYPE(JSON_EXTRACT(segments, '$[1]')) = 'OBJECT')
  AND (JSON_LENGTH(segments) <= 2 OR JSON_TYPE(JSON_EXTRACT(segments, '$[2]')) = 'OBJECT')
  AND (JSON_LENGTH(segments) <= 3 OR JSON_TYPE(JSON_EXTRACT(segments, '$[3]')) = 'OBJECT')
  AND (JSON_LENGTH(segments) <= 4 OR JSON_TYPE(JSON_EXTRACT(segments, '$[4]')) = 'OBJECT')
  AND (JSON_LENGTH(segments) <= 5 OR JSON_TYPE(JSON_EXTRACT(segments, '$[5]')) = 'OBJECT')
  AND (JSON_LENGTH(segments) <= 6 OR JSON_TYPE(JSON_EXTRACT(segments, '$[6]')) = 'OBJECT')
  AND (JSON_LENGTH(segments) <= 7 OR JSON_TYPE(JSON_EXTRACT(segments, '$[7]')) = 'OBJECT')
  AND (JSON_LENGTH(segments) <= 8 OR JSON_TYPE(JSON_EXTRACT(segments, '$[8]')) = 'OBJECT')
  AND (JSON_LENGTH(segments) <= 9 OR JSON_TYPE(JSON_EXTRACT(segments, '$[9]')) = 'OBJECT')
  AND (JSON_LENGTH(segments) <= 10 OR JSON_TYPE(JSON_EXTRACT(segments, '$[10]')) = 'OBJECT')
  AND (JSON_LENGTH(segments) <= 11 OR JSON_TYPE(JSON_EXTRACT(segments, '$[11]')) = 'OBJECT')
);
