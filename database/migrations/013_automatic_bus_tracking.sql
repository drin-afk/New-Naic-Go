-- Keep all recorded events; extend current bus states for automatic driver reporting.
ALTER TABLE bus_operations DROP CONSTRAINT IF EXISTS bus_operations_status_check;
ALTER TABLE bus_operations ADD CONSTRAINT bus_operations_status_check CHECK (status IN ('arrived','boarding','ready','departed','incoming','delayed','awaiting_schedule','on_trip','returning','unavailable'));
ALTER TABLE bus_operation_events DROP CONSTRAINT IF EXISTS bus_operation_events_status_check;
ALTER TABLE bus_operation_events ADD CONSTRAINT bus_operation_events_status_check CHECK (status IN ('arrived','boarding','ready','departed','incoming','delayed','awaiting_schedule','on_trip','returning','unavailable'));
ALTER TABLE bus_operations ADD COLUMN IF NOT EXISTS driver_report_id BIGINT REFERENCES vehicle_availability_reports(id);
CREATE INDEX IF NOT EXISTS idx_bus_events_trip_samples ON bus_operation_events(vehicle_id,terminal_id,route_id,occurred_at,id) WHERE status IN ('arrived','departed');
ALTER TABLE vehicle_availability_reports ADD COLUMN IF NOT EXISTS assignment_id BIGINT REFERENCES vehicle_assignments(id);
