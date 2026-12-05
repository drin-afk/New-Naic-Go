function publicFareSql(fare = 'f', route = 'r') {
  return `${fare}.is_current = 1 AND (
    (${route}.is_demo = 0 AND ${fare}.fare_type <> 'requires_confirmation'
      AND ${fare}.verification_status <> 'demo'
      AND ${fare}.amount_min IS NOT NULL AND ${fare}.amount_min >= 0
      AND (${fare}.fare_type <> 'range' OR ${fare}.amount_max >= ${fare}.amount_min)
      AND (${fare}.effective_date IS NULL OR ${fare}.effective_date <= CURRENT_DATE)
      AND (${fare}.fare_type <> 'stop_to_stop' OR (${fare}.origin_stop_id IS NOT NULL AND ${fare}.destination_stop_id IS NOT NULL))
      AND (${fare}.fare_type <> 'distance' OR EXISTS (SELECT 1 FROM route_fare_rules current_link JOIN fare_rules current_rule ON current_rule.id=current_link.rule_id
        WHERE current_link.route_id=${fare}.route_id AND current_link.rule_id=${fare}.fare_rule_id AND current_link.approved_by IS NOT NULL
          AND current_rule.verification_status='verified' AND current_rule.effective_from<=CURRENT_DATE
          AND (current_rule.effective_until IS NULL OR current_rule.effective_until>=CURRENT_DATE))))
  )`;
}

module.exports = { publicFareSql };
