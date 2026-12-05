-- Additive only: existing coordinates, research, fares and geometry are preserved.
ALTER TABLE terminals ADD COLUMN association_name VARCHAR(150) NULL;
ALTER TABLE route_paths ADD COLUMN needs_recalculation TINYINT(1) NOT NULL DEFAULT 0;

ALTER TABLE routes MODIFY distance_km DECIMAL(9,3) NULL;
