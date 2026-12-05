const fs = require('node:fs');
const path = require('node:path');

const boundary = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../../../database/research/naic-boundary.geojson'), 'utf8'));
const polygons = boundary.geometry.type === 'Polygon'
  ? [boundary.geometry.coordinates]
  : boundary.geometry.coordinates;
const ringSql = ring => {
  if (!ring.every(point => point.length >= 2 && point.slice(0,2).every(Number.isFinite))) throw new Error('Invalid municipal boundary.');
  return `polygon '((${ring.map(([longitude,latitude]) => `${longitude},${latitude}`).join('),(')}))'`;
};

/**
 * Documented primary and secondary main-road corridors in Naic, Cavite
 * used for automated main-road proximity/frontage verification and warnings.
 * Coordinates are [longitude, latitude] waypoints along documented OpenStreetMap road alignments.
 * Note: Reference corridor polylines assist administrator review and do not replace on-site survey confirmation.
 */
const MAIN_ROAD_CORRIDORS = [
  {
    id: 'antero-soriano-highway',
    name: 'Antero Soriano Highway (Coastal / Centennial Road)',
    classification: 'primary_national_highway',
    source: 'OpenStreetMap road network alignment (ODbL)',
    coordinates: [
      [120.7510, 14.3115],
      [120.7595, 14.3168],
      [120.7662, 14.3193],
      [120.7706, 14.3216],
      [120.7718, 14.3218],
      [120.7780, 14.3248],
      [120.7890, 14.3315],
      [120.8020, 14.3395],
    ],
  },
  {
    id: 'governors-drive',
    name: "Governor's Drive (Juanito R. Remulla Sr. Road)",
    classification: 'primary_provincial_highway',
    source: 'OpenStreetMap road network alignment (ODbL)',
    coordinates: [
      [120.7640, 14.3185],
      [120.7665, 14.3190],
      [120.7685, 14.3208],
      [120.7745, 14.3175],
      [120.7850, 14.3120],
      [120.7960, 14.3082],
      [120.8040, 14.3061],
      [120.8180, 14.3015],
    ],
  },
  {
    id: 'sabang-trece-road',
    name: 'Sabang Road / Naic–Trece Martires Road',
    classification: 'secondary_main_road',
    source: 'OpenStreetMap road network alignment (ODbL)',
    coordinates: [
      [120.7681, 14.3210],
      [120.7706, 14.3218],
      [120.7735, 14.3212],
      [120.7820, 14.3195],
      [120.7950, 14.3180],
      [120.8070, 14.3218],
    ],
  },
  {
    id: 'naic-indang-road',
    name: 'Naic–Indang Road',
    classification: 'secondary_main_road',
    source: 'OpenStreetMap road network alignment (ODbL)',
    coordinates: [
      [120.7665, 14.3188],
      [120.7683, 14.3211],
      [120.7710, 14.3150],
      [120.7760, 14.3060],
      [120.7830, 14.2940],
      [120.7910, 14.2800],
    ],
  },
  {
    id: 'naic-poblacion-market-road',
    name: 'Poblacion / Naic Public Market & Town Plaza Corridor',
    classification: 'municipal_main_corridor',
    source: 'OpenStreetMap road network alignment (ODbL)',
    coordinates: [
      [120.7637, 14.3190],
      [120.7639, 14.3192],
      [120.7665, 14.3190],
      [120.7675, 14.3203],
      [120.7684, 14.3210],
    ],
  },
  {
    id: 'pasinaya-timalan-access-road',
    name: 'Timalan–Pasinaya Main Access Road',
    classification: 'municipal_main_corridor',
    source: 'OpenStreetMap road network alignment (ODbL)',
    coordinates: [
      [120.7990, 14.3270],
      [120.8012, 14.3245],
      [120.8027, 14.3228],
      [120.8040, 14.3180],
    ],
  },
];

function inRing(x, y, ring) {
  let inside = false;
  for (let i = 1; i < ring.length; i++) {
    const [ax, ay] = ring[i - 1];
    const [bx, by] = ring[i];
    if ((ay > y) !== (by > y) && x < (bx - ax) * (y - ay) / (by - ay) + ax) inside = !inside;
  }
  return inside;
}

function isInNaic(latitude, longitude) {
  const lat = Number(latitude);
  const lng = Number(longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  return polygons.some(([shell, ...holes]) => inRing(lng, lat, shell)
    && !holes.some((hole) => inRing(lng, lat, hole)));
}

/**
 * Shortest distance in metres from a point (lat, lng) to a line segment [lng1, lat1] -> [lng2, lat2]
 * using local equirectangular projection around Naic (~14.32°N).
 */
function pointToSegmentDistanceMetres(lat, lng, [lng1, lat1], [lng2, lat2]) {
  const rad = Math.PI / 180;
  const cosLat = Math.cos(lat * rad);
  const mPerDegLat = 111132.92;
  const mPerDegLng = 111412.84 * cosLat;

  const px = (lng - lng1) * mPerDegLng;
  const py = (lat - lat1) * mPerDegLat;
  const sx = (lng2 - lng1) * mPerDegLng;
  const sy = (lat2 - lat1) * mPerDegLat;

  const segLenSq = sx * sx + sy * sy;
  const t = segLenSq === 0 ? 0 : Math.max(0, Math.min(1, (px * sx + py * sy) / segLenSq));
  const dx = px - t * sx;
  const dy = py - t * sy;
  return Math.sqrt(dx * dx + dy * dy);
}

/**
 * Compute distance in metres from a point to the nearest documented Naic main-road corridor,
 * plus distance to the municipal boundary polygon edge.
 */
function checkMainRoadProximity(latitude, longitude) {
  const lat = Number(latitude);
  const lng = Number(longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    return null;
  }

  let nearestRoad = null;
  let minRoadDist = Infinity;

  for (const corridor of MAIN_ROAD_CORRIDORS) {
    const coords = corridor.coordinates;
    for (let i = 1; i < coords.length; i++) {
      const d = pointToSegmentDistanceMetres(lat, lng, coords[i - 1], coords[i]);
      if (d < minRoadDist) {
        minRoadDist = d;
        nearestRoad = corridor;
      }
    }
  }

  // Also compute distance to the closest municipal boundary segment
  let minBoundaryDist = Infinity;
  for (const [shell] of polygons) {
    for (let i = 1; i < shell.length; i++) {
      const d = pointToSegmentDistanceMetres(lat, lng, shell[i - 1], shell[i]);
      if (d < minBoundaryDist) minBoundaryDist = d;
    }
  }

  const roadDistanceMetres = Math.round(minRoadDist);
  const boundaryDistanceMetres = Math.round(minBoundaryDist);
  const insideNaic = isInNaic(lat, lng);

  let frontageAssessment = 'needs_manual_review';
  let suggestedRoadAccess = 'needs_review';
  if (insideNaic) {
    if (roadDistanceMetres <= 80) {
      frontageAssessment = 'direct_frontage';
      suggestedRoadAccess = 'direct_main_road';
    } else if (roadDistanceMetres <= 300) {
      frontageAssessment = 'accessible_proximity';
      suggestedRoadAccess = 'accessible_main_road';
    }
  } else {
    frontageAssessment = 'outside_naic_boundary';
    suggestedRoadAccess = 'out_of_scope';
  }

  const warnings = [];
  if (!insideNaic) {
    warnings.push('Coordinates fall outside the mapped Naic municipal boundary polygon (OpenStreetMap relation 1491193).');
  } else if (boundaryDistanceMetres <= 150) {
    warnings.push(`Coordinates are within ${boundaryDistanceMetres} m of the municipal boundary edge; confirm Naic jurisdiction.`);
  }
  if (insideNaic && roadDistanceMetres > 300) {
    warnings.push(`Pin is ${roadDistanceMetres} m from the nearest documented main-road corridor (${nearestRoad?.name || 'unknown'}). Confirm main-road access before publication.`);
  }

  return {
    inside_naic: insideNaic,
    nearest_main_road: nearestRoad ? nearestRoad.name : null,
    nearest_road_classification: nearestRoad ? nearestRoad.classification : null,
    road_distance_metres: roadDistanceMetres,
    boundary_distance_metres: boundaryDistanceMetres,
    frontage_assessment: frontageAssessment,
    suggested_road_access: suggestedRoadAccess,
    warnings,
    source_reference: boundary.properties?.source || 'OpenStreetMap relation 1491193 & Naic main-road corridor reference (ODbL)',
    dataset_limitations: 'Automated polygon and corridor proximity checks use OpenStreetMap reference geometry; exact terminal entrance frontage still requires administrator review.',
  };
}

function naicBoundarySql(alias) {
  if (!/^[a-z][a-z0-9_]*$/.test(alias)) throw new Error('Invalid SQL alias');
  const point = `point(${alias}.longitude::double precision, ${alias}.latitude::double precision)`;
  // PostgreSQL's built-in geometric types cover multipolygons and holes here;
  // installing PostGIS is unnecessary for this bounded municipal lookup.
  return `(${alias}.longitude IS NOT NULL AND ${alias}.latitude IS NOT NULL AND (${polygons.map(([shell,...holes]) =>
    `(${point} <@ ${ringSql(shell)}${holes.map(hole => ` AND NOT (${point} <@ ${ringSql(hole)})`).join('')})`).join(' OR ')}))`;
}

module.exports = {
  boundary,
  MAIN_ROAD_CORRIDORS,
  isInNaic,
  checkMainRoadProximity,
  naicBoundarySql,
};
