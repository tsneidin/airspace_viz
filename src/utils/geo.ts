import type {
  AirspaceConflict,
  AirspaceExcursion,
  AirspaceVolume,
  RouteSample,
  Waypoint,
} from '../types/airspace';

const NM_PER_DEG_LAT = 60.0;
const FT_PER_NM = 6076.12;
const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;

export function ftToNm(ft: number): number {
  return ft / FT_PER_NM;
}

export function nmToFt(nm: number): number {
  return nm * FT_PER_NM;
}

/**
 * Convert lat/lon to local Three.js ENU coordinates in NM.
 * +X = East, -Z = North (so top-down camera has North up, East right).
 */
export function latLonToNm(
  lat: number,
  lon: number,
  originLat: number,
  originLon: number
): { xNm: number; zNm: number } {
  const cosLat = Math.cos(originLat * DEG_TO_RAD);
  const xNm = (lon - originLon) * NM_PER_DEG_LAT * cosLat;
  const zNm = -(lat - originLat) * NM_PER_DEG_LAT;
  return { xNm, zNm };
}

export function nmToLatLon(
  xNm: number,
  zNm: number,
  originLat: number,
  originLon: number
): { lat: number; lon: number } {
  const cosLat = Math.cos(originLat * DEG_TO_RAD);
  const lat = originLat - zNm / NM_PER_DEG_LAT;
  const lon = originLon + xNm / (NM_PER_DEG_LAT * Math.max(0.01, cosLat));
  return { lat, lon };
}

export function haversineNm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 3440.065; // Earth radius in NM
  const dLat = (lat2 - lat1) * DEG_TO_RAD;
  const dLon = (lon2 - lon1) * DEG_TO_RAD;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * DEG_TO_RAD) *
      Math.cos(lat2 * DEG_TO_RAD) *
      Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function bearingDeg(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const y = Math.sin((lon2 - lon1) * DEG_TO_RAD) * Math.cos(lat2 * DEG_TO_RAD);
  const x =
    Math.cos(lat1 * DEG_TO_RAD) * Math.sin(lat2 * DEG_TO_RAD) -
    Math.sin(lat1 * DEG_TO_RAD) *
      Math.cos(lat2 * DEG_TO_RAD) *
      Math.cos((lon2 - lon1) * DEG_TO_RAD);
  return ((Math.atan2(y, x) * RAD_TO_DEG) + 360) % 360;
}

export function offsetLatLon(
  lat: number,
  lon: number,
  distanceNm: number,
  bearingDegrees: number
): [number, number] {
  const rad = bearingDegrees * DEG_TO_RAD;
  const dLat = (distanceNm * Math.cos(rad)) / NM_PER_DEG_LAT;
  const dLon =
    (distanceNm * Math.sin(rad)) /
    (NM_PER_DEG_LAT * Math.max(0.01, Math.cos(lat * DEG_TO_RAD)));
  return [lon + dLon, lat + dLat];
}

export function circlePolygon(
  centerLat: number,
  centerLon: number,
  radiusNm: number,
  segments = 48
): [number, number][] {
  const pts: [number, number][] = [];
  for (let i = 0; i < segments; i++) {
    const angle = (i / segments) * 360;
    pts.push(offsetLatLon(centerLat, centerLon, radiusNm, angle));
  }
  return pts;
}

export function sectorRingPolygon(
  centerLat: number,
  centerLon: number,
  innerNm: number,
  outerNm: number,
  startDeg: number,
  endDeg: number,
  steps = 20
): [number, number][] {
  const pts: [number, number][] = [];
  const span = endDeg >= startDeg ? endDeg - startDeg : 360 - startDeg + endDeg;
  for (let i = 0; i <= steps; i++) {
    const deg = startDeg + (span * i) / steps;
    pts.push(offsetLatLon(centerLat, centerLon, outerNm, deg));
  }
  if (innerNm > 0) {
    for (let i = steps; i >= 0; i--) {
      const deg = startDeg + (span * i) / steps;
      pts.push(offsetLatLon(centerLat, centerLon, innerNm, deg));
    }
  }
  return pts;
}

export function pointInPolygon(
  lon: number,
  lat: number,
  polygon: [number, number][]
): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const xi = polygon[i][0];
    const yi = polygon[i][1];
    const xj = polygon[j][0];
    const yj = polygon[j][1];
    const intersect =
      yi > lat !== yj > lat &&
      lon < ((xj - xi) * (lat - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function analyzeFlightConflicts(
  waypoints: Waypoint[],
  airspaces: AirspaceVolume[]
): {
  totalDistNm: number;
  conflicts: AirspaceConflict[];
  excursions: AirspaceExcursion[];
  samples: RouteSample[];
} {
  if (waypoints.length < 2) {
    return { totalDistNm: 0, conflicts: [], excursions: [], samples: [] };
  }

  const samples: RouteSample[] = [];
  let cumulativeDist = 0;

  for (let i = 0; i < waypoints.length - 1; i++) {
    const a = waypoints[i];
    const b = waypoints[i + 1];
    const segDist = haversineNm(a.lat, a.lon, b.lat, b.lon);
    const steps = Math.max(8, Math.ceil(segDist * 4));

    for (let s = 0; s <= steps; s++) {
      if (i > 0 && s === 0) continue;
      const t = s / steps;
      const lat = a.lat + (b.lat - a.lat) * t;
      const lon = a.lon + (b.lon - a.lon) * t;
      const altFt = a.altFt + (b.altFt - a.altFt) * t;
      const distNm = cumulativeDist + segDist * t;

      const activeIds: string[] = [];
      for (const vol of airspaces) {
        if (
          altFt >= vol.floorFt &&
          altFt <= vol.ceilingFt &&
          pointInPolygon(lon, lat, vol.polygon)
        ) {
          activeIds.push(vol.id);
        }
      }
      samples.push({ distNm, lat, lon, altFt, activeAirspaceIds: activeIds });
    }
    cumulativeDist += segDist;
  }

  const conflictMap = new Map<string, AirspaceConflict>();
  const volMap = new Map(airspaces.map((v) => [v.id, v]));
  const excursions: AirspaceExcursion[] = [];
  let prevActive = new Set<string>();

  for (const sample of samples) {
    const currActive = new Set(sample.activeAirspaceIds);
    for (const id of sample.activeAirspaceIds) {
      const vol = volMap.get(id);
      if (!vol) continue;
      if (!prevActive.has(id)) {
        excursions.push({
          id: `${id}-exc-${excursions.length}`,
          airspaceId: id,
          airspaceName: vol.name,
          airspaceClass: vol.airspaceClass,
          distNm: sample.distNm,
          lat: sample.lat,
          lon: sample.lon,
          altFt: sample.altFt,
        });
      }
      const existing = conflictMap.get(id);
      if (!existing) {
        conflictMap.set(id, {
          airspaceId: id,
          airspaceName: vol.name,
          airspaceClass: vol.airspaceClass,
          floorFt: vol.floorFt,
          ceilingFt: vol.ceilingFt,
          entryDistNm: sample.distNm,
          exitDistNm: sample.distNm,
          minAltFt: sample.altFt,
          maxAltFt: sample.altFt,
          controllingAgency: vol.controllingAgency,
          frequency: vol.frequency,
        });
      } else {
        existing.exitDistNm = sample.distNm;
        existing.minAltFt = Math.min(existing.minAltFt, sample.altFt);
        existing.maxAltFt = Math.max(existing.maxAltFt, sample.altFt);
      }
    }
    prevActive = currActive;
  }

  return {
    totalDistNm: cumulativeDist,
    conflicts: Array.from(conflictMap.values()),
    excursions,
    samples,
  };
}
