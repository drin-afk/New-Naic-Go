const decimal = (s, scale = 4) => {
  if (!/^\d+(\.\d{1,4})?$/.test(String(s))) throw Error('Use nonnegative decimal strings with at most four fractional digits.');
  const [a, b = ''] = String(s).split('.');
  return BigInt(a) * 10n ** BigInt(scale) + BigInt(b.padEnd(scale, '0'));
};

const tariffDate = () => new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Manila',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
}).format(new Date());

const validDate = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && Number.isFinite(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s;

function rounded(n, step, mode) {
  const q = n / step;
  const r = n % step;
  return (q + ((mode === 'ceil' && r > 0n) || (mode === 'nearest_half_up' && r * 2n >= step) ? 1n : 0n)) * step;
}

function rationalRound(n, den, step, mode) {
  const unit = den * step;
  const q = n / unit;
  const r = n % unit;
  return (q + ((mode === 'ceil' && r > 0n) || (mode === 'nearest_half_up' && r * 2n >= unit) ? 1n : 0n)) * step;
}

function validateRule(rule) {
  const f = typeof rule.formula_json === 'string' ? JSON.parse(rule.formula_json) : rule.formula_json;
  if (
    !['distance', 'fixed'].includes(rule.fare_type)
    || rule.currency !== 'PHP'
    || !validDate(rule.effective_from)
    || (rule.effective_until && !validDate(rule.effective_until))
    || (rule.effective_until && rule.effective_until < rule.effective_from)
    || !f
    || !['floor', 'ceil', 'nearest_half_up'].includes(f.rounding)
    || !['before_rounding', 'after_rounding'].includes(f.discount_order)
  ) {
    throw Error('Complete tariff dates, currency and rounding rules are required.');
  }
  decimal(rule.rounding_increment);
  if (decimal(rule.rounding_increment) < 100n || decimal(rule.rounding_increment) % 100n !== 0n) {
    throw Error('Rounding increment must use whole centavos.');
  }
  if (rule.fare_type === 'fixed') {
    decimal(rule.fixed_fare);
  } else {
    decimal(rule.base_fare);
    decimal(rule.additional_rate);
    if (decimal(rule.base_distance_km) % 10n !== 0n) throw Error('Document base distance in whole metres.');
    if (!['ceil_km', 'exact_metre'].includes(f.distance_rounding)) throw Error('Document distance rounding.');
  }
  if (!f.discount_bps || Object.values(f.discount_bps).some((x) => !Number.isInteger(x) || x < 0 || x > 10000)) {
    throw Error('Document passenger discount rules.');
  }
  if (f.special_trip_fare != null && f.special_trip_fare !== '') {
    decimal(f.special_trip_fare);
  }
  if (f.stop_fares != null) {
    if (typeof f.stop_fares !== 'object' || Array.isArray(f.stop_fares)) {
      throw Error('Stop-to-stop fare schedule must be a key-value map.');
    }
    for (const val of Object.values(f.stop_fares)) {
      decimal(val);
    }
  }
  return f;
}

/**
 * Look up a stop-to-stop or intermediate destination fare in `formula_json.stop_fares`
 * using origin/destination stop IDs or normalized stop names.
 */
function lookupStopFare(f, options = {}) {
  if (!f.stop_fares || typeof f.stop_fares !== 'object') return null;
  const { originStopId, destinationStopId, originStopName, destinationStopName } = options;
  const candidates = [];
  if (originStopId && destinationStopId) {
    candidates.push(`${originStopId}->${destinationStopId}`, `${originStopId}-${destinationStopId}`);
  }
  if (originStopName && destinationStopName) {
    const norm = (s) => String(s).trim().toLowerCase().replace(/\s+/g, ' ');
    candidates.push(`${norm(originStopName)}->${norm(destinationStopName)}`, `${originStopName}->${destinationStopName}`);
  }
  if (destinationStopId) {
    candidates.push(`to:${destinationStopId}`, String(destinationStopId));
  }
  if (destinationStopName) {
    const norm = (s) => String(s).trim().toLowerCase().replace(/\s+/g, ' ');
    candidates.push(`to:${norm(destinationStopName)}`, norm(destinationStopName), destinationStopName);
  }
  for (const key of candidates) {
    if (Object.hasOwn(f.stop_fares, key) && f.stop_fares[key] != null) {
      return { key, amountStr: String(f.stop_fares[key]) };
    }
  }
  return null;
}

/**
 * Calculate official fare for a single rule.
 * Signature backwards-compatible with `calculateFare(rule, distanceMetres, passenger='regular', date=tariffDate(), options={})`.
 */
function calculateFare(rule, distanceMetres, passenger = 'regular', date = tariffDate(), options = {}) {
  if (
    rule.verification_status !== 'verified'
    || date < rule.effective_from
    || (rule.effective_until && date > rule.effective_until)
  ) {
    throw Error('No currently verified applicable tariff.');
  }
  const f = validateRule(rule);
  let amount;
  let den = 1000n;
  let mode = rule.fare_type;
  const serviceType = options.serviceType || rule.service_type || 'standard';

  const stopMatch = lookupStopFare(f, options);
  if (serviceType === 'special' && f.special_trip_fare != null && f.special_trip_fare !== '') {
    amount = decimal(f.special_trip_fare) * den;
    mode = 'special_trip';
  } else if (stopMatch) {
    amount = decimal(stopMatch.amountStr) * den;
    mode = 'stop_to_stop';
  } else if (rule.fare_type === 'fixed') {
    amount = decimal(rule.fixed_fare) * den;
  } else {
    if (!Number.isSafeInteger(distanceMetres) || distanceMetres < 0) {
      throw Error('A validated fare distance in whole metres is required.');
    }
    const baseMetres = decimal(rule.base_distance_km, 4) / 10n;
    let extra = BigInt(distanceMetres) > baseMetres ? BigInt(distanceMetres) - baseMetres : 0n;
    if (f.distance_rounding === 'ceil_km') extra = ((extra + 999n) / 1000n) * 1000n;
    amount = decimal(rule.base_fare) * den + decimal(rule.additional_rate) * extra;
  }

  const step = decimal(rule.rounding_increment);
  const bps = passenger === 'regular' ? 0 : f.discount_bps[passenger];
  if (bps === undefined) throw Error('Discount applicability is undocumented.');

  // Special trips are charter/private hire unless special_trip_discount is explicitly enabled
  const effectiveBps = mode === 'special_trip' && f.special_trip_discount !== true ? 0 : bps;

  if (f.discount_order === 'after_rounding') {
    amount = rationalRound(amount, den, step, f.rounding);
    den = 1n;
  }
  amount = amount * BigInt(10000 - effectiveBps);
  den *= 10000n;
  amount = rationalRound(amount, den, step, f.rounding);
  const cents = rounded(amount, 100n, f.rounding) / 100n;

  return {
    amount: `${cents / 100n}.${String(cents % 100n).padStart(2, '0')}`,
    currency: 'PHP',
    label: mode === 'special_trip'
      ? 'Calculated from official special-trip tariff'
      : mode === 'stop_to_stop'
        ? 'Calculated from official stop-to-stop tariff schedule'
        : 'Calculated from official fare matrix',
    passenger,
    service_type: serviceType,
    calculation_mode: mode,
    rule_id: rule.id,
    effective_from: rule.effective_from,
    last_reviewed_at: rule.last_reviewed_at,
    computation: {
      distance_metres: distanceMetres,
      discount_bps: effectiveBps,
      stop_key: stopMatch?.key || null,
      formula: f,
    },
  };
}

/**
 * Select the unique verified applicable rule from a set of linked route_fare_rules for a route,
 * honoring operator/TODA specificity, stop-to-stop pairs, and service type (standard/shared/special).
 * Returns `{ rule, error }` where `rule` is null if no rule matches or multiple rules conflict ambiguously.
 */
function selectApplicableRule(rules, { operatorId = null, originStopId = null, destinationStopId = null, serviceType = null } = {}) {
  if (!Array.isArray(rules) || !rules.length) {
    return { rule: null, reason: 'No verified official tariff is linked to this route.' };
  }

  // Filter rules that are compatible with the requested criteria
  const compatible = rules.filter((r) => {
    if (operatorId != null && r.operator_id != null && Number(r.operator_id) !== Number(operatorId)) return false;
    if (serviceType != null && r.service_type != null && r.service_type !== serviceType) {
      // Allow a rule that defines special_trip_fare in formula_json to answer special trip queries
      const f = typeof r.formula_json === 'string' ? JSON.parse(r.formula_json || '{}') : (r.formula_json || {});
      if (!(serviceType === 'special' && f.special_trip_fare != null)) return false;
    }
    if (originStopId != null && r.origin_stop_id != null && Number(r.origin_stop_id) !== Number(originStopId)) return false;
    if (destinationStopId != null && r.destination_stop_id != null && Number(r.destination_stop_id) !== Number(destinationStopId)) return false;
    // If the rule is restricted to a specific stop pair or operator, require that context when multiple rules exist
    if (operatorId == null && r.operator_id != null && rules.length > 1) return false;
    if (originStopId == null && r.origin_stop_id != null) return false;
    if (destinationStopId == null && r.destination_stop_id != null) return false;
    return true;
  });

  if (!compatible.length) {
    return { rule: null, reason: 'No verified tariff matches the requested operator, stop pair, or service type.' };
  }
  if (compatible.length === 1) {
    return { rule: compatible[0], reason: null };
  }

  // Score specificity: exact stop-pair match > single stop match > operator/TODA match > serviceType match > general route rule
  const scored = compatible.map((r) => {
    let score = 0;
    if (originStopId != null && Number(r.origin_stop_id) === Number(originStopId)) score += 4;
    if (destinationStopId != null && Number(r.destination_stop_id) === Number(destinationStopId)) score += 4;
    if (operatorId != null && Number(r.operator_id) === Number(operatorId)) score += 2;
    if (serviceType != null && r.service_type === serviceType) score += 1;
    return { r, score };
  }).sort((a, b) => b.score - a.score);

  if (scored.length > 1 && scored[0].score === scored[1].score) {
    return { rule: null, reason: 'Ambiguous overlapping tariff rules found for this route; administrator must clarify applicability.' };
  }
  return { rule: scored[0].r, reason: null };
}

function totalFares(segments) {
  if (!segments.length || segments.some((s) => !s?.amount)) return { amount: null, label: 'Fare not available' };
  const cents = segments.reduce((n, s) => n + decimal(s.amount, 4) / 100n, 0n);
  return { amount: `${cents / 100n}.${String(cents % 100n).padStart(2, '0')}`, currency: 'PHP', segments };
}

module.exports = {
  calculateFare,
  validateRule,
  selectApplicableRule,
  lookupStopFare,
  totalFares,
  tariffDate,
  validDate,
};
