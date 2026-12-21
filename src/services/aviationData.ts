import { buildSampleAirspace, SAMPLE_AIRPORTS } from '../data/sampleAirports';
import type { Airport, AirspaceClass, AirspaceVolume, Runway } from '../types/airspace';
import {
  loadOurAirportsFrequencies,
  resolveOurAirportsFrequency,
} from './frequencyService';

const FAA_AIRPORTS_URL =
  'https://services6.arcgis.com/ssFJjBXIUyZDrSYZ/arcgis/rest/services/US_Airport/FeatureServer/0/query';
const FAA_RUNWAYS_URL =
  'https://services6.arcgis.com/ssFJjBXIUyZDrSYZ/arcgis/rest/services/Runways/FeatureServer/0/query';
const FAA_CLASS_AIRSPACE_URL =
  'https://services6.arcgis.com/ssFJjBXIUyZDrSYZ/arcgis/rest/services/Class_Airspace/FeatureServer/0/query';
const FAA_SUA_URL =
  'https://services6.arcgis.com/ssFJjBXIUyZDrSYZ/arcgis/rest/services/Special_Use_Airspace/FeatureServer/0/query';

function parseAltFt(val: unknown, uom: unknown, fallbackFt: number): number {
  if (typeof val === 'number' && !Number.isNaN(val)) {
    return uom === 'FL' ? val * 100 : val;
  }
  if (typeof val === 'string') {
    const trimmed = val.trim().toUpperCase();
    if (trimmed === 'SFC' || trimmed === 'GND' || trimmed === 'SURFACE') return 0;
    if (trimmed.startsWith('FL')) {
      const fl = Number.parseFloat(trimmed.slice(2));
      if (!Number.isNaN(fl)) return fl * 100;
    }
    const num = Number.parseFloat(trimmed);
    if (!Number.isNaN(num)) return uom === 'FL' ? num * 100 : num;
  }
  return fallbackFt;
}

function mapFaaClass(rawClass: unknown, typeCode: unknown): AirspaceClass | null {
  const cls = String(rawClass ?? '').toUpperCase().trim();
  const typ = String(typeCode ?? '').toUpperCase().trim();
  if (cls === 'B' || cls === 'CLASS B') return 'B';
  if (cls === 'C' || cls === 'CLASS C') return 'C';
  if (cls === 'D' || cls === 'CLASS D') return 'D';
  if (cls === 'E' || cls === 'CLASS E') return 'E';
  if (typ === 'R' || typ.includes('RESTRICTED')) return 'RESTRICTED';
  if (typ === 'P' || typ.includes('PROHIBITED')) return 'PROHIBITED';
  if (typ === 'MOA') return 'MOA';
  if (typ === 'W' || typ.includes('WARNING')) return 'WARNING';
  if (typ.includes('TFR')) return 'TFR';
  return null;
}

function extractRings(geometry: {
  type?: string;
  coordinates?: unknown;
}): [number, number][][] {
  if (!geometry || !geometry.coordinates) return [];
  if (geometry.type === 'Polygon') {
    const coords = geometry.coordinates as [number, number][][];
    return coords[0] ? [coords[0]] : [];
  }
  if (geometry.type === 'MultiPolygon') {
    const polys = geometry.coordinates as [number, number][][][];
    return polys.map((p) => p[0]).filter(Boolean);
  }
  return [];
}

export async function searchAirports(query: string): Promise<Airport[]> {
  const q = query.trim().toUpperCase();
  const localMatches = SAMPLE_AIRPORTS.filter(
    (a) =>
      !q ||
      a.icao.includes(q) ||
      (a.iata && a.iata.includes(q)) ||
      a.name.toUpperCase().includes(q) ||
      a.city.toUpperCase().includes(q)
  );

  if (q.length < 3) return localMatches;

  try {
    const safeQ = q.replace(/'/g, '');
    const where = `IDENT LIKE '%${safeQ}%' OR ICAO_ID LIKE '%${safeQ}%' OR NAME LIKE '%${safeQ}%'`;
    const params = new URLSearchParams({
      where,
      outFields: 'IDENT,ICAO_ID,NAME,SERVCITY,STATE,ELEVATION',
      returnGeometry: 'true',
      outSR: '4326',
      resultRecordCount: '10',
      f: 'geojson',
    });
    const res = await fetch(`${FAA_AIRPORTS_URL}?${params}`, {
      signal: AbortSignal.timeout(4500),
    });
    if (!res.ok) return localMatches;
    const data = await res.json();
    const remote: Airport[] = [];
    for (const feat of data.features ?? []) {
      const p = feat.properties ?? {};
      const coords = feat.geometry?.coordinates;
      if (!Array.isArray(coords) || coords.length < 2) continue;
      const icao = String(p.ICAO_ID || p.IDENT || '').toUpperCase();
      if (!icao || localMatches.some((m) => m.icao === icao)) continue;
      remote.push({
        icao,
        iata: p.IDENT ? String(p.IDENT).toUpperCase() : undefined,
        name: String(p.NAME || icao),
        city: [p.SERVCITY, p.STATE].filter(Boolean).join(', ') || 'United States',
        lat: Number(coords[1]),
        lon: Number(coords[0]),
        elevationFt: Number(p.ELEVATION) || 0,
        runways: [],
      });
    }
    return [...localMatches, ...remote].slice(0, 12);
  } catch {
    return localMatches;
  }
}

export async function fetchRunwaysForAirport(airport: Airport): Promise<Runway[]> {
  if (airport.runways.length > 0) return airport.runways;
  try {
    const ident = (airport.iata || airport.icao).replace(/'/g, '');
    const params = new URLSearchParams({
      where: `AIRPORT_ID='${ident}' OR DESIGNATOR LIKE '${ident}%'`,
      outFields: 'DESIGNATOR,LENGTH,WIDTH',
      returnGeometry: 'true',
      outSR: '4326',
      resultRecordCount: '12',
      f: 'geojson',
    });
    const res = await fetch(`${FAA_RUNWAYS_URL}?${params}`, {
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return [];
    const data = await res.json();
    const runways: Runway[] = [];
    for (const feat of data.features ?? []) {
      const p = feat.properties ?? {};
      const id = String(p.DESIGNATOR || 'RWY');
      const numMatch = id.match(/^(\d{1,2})/);
      const headingDeg = numMatch ? Number.parseInt(numMatch[1], 10) * 10 : 90;
      runways.push({
        id,
        headingDeg,
        lengthFt: Number(p.LENGTH) || 8000,
        widthFt: Number(p.WIDTH) || 150,
      });
    }
    return runways;
  } catch {
    return [];
  }
}

const KNOWN_TOWER_FREQS: { match: string[]; agency: string; freq: string }[] = [
  { match: ['ANOKA', 'KANE', 'ANE'], agency: 'Anoka Tower', freq: '132.4 MHz' },
  { match: ['CRYSTAL', 'KMIC', 'MIC'], agency: 'Crystal Tower', freq: '120.7 MHz' },
  { match: ['FLYING CLOUD', 'KFCM', 'FCM'], agency: 'Flying Cloud Tower', freq: '125.2 MHz' },
  { match: ['ST. PAUL', 'ST PAUL', 'KSTP', 'STP'], agency: 'St. Paul Tower', freq: '119.1 MHz' },
  { match: ['DUPAGE', 'KDPA', 'DPA'], agency: 'DuPage Tower', freq: '120.9 MHz' },
  { match: ['AURORA', 'KARR', 'ARR'], agency: 'Aurora Tower', freq: '120.6 MHz' },
  { match: ['CHICAGO EXEC', 'KPWK', 'PWK', 'PALWAUKEE'], agency: 'Executive Tower', freq: '119.9 MHz' },
  { match: ['WAUKEGAN', 'KUGN', 'UGN'], agency: 'Waukegan Tower', freq: '120.05 MHz' },
  { match: ['GARY', 'KGYY', 'GYY'], agency: 'Gary Tower', freq: '125.6 MHz' },
];

const KNOWN_APPROACH_FREQS: { match: string[]; agency: string; freq: string }[] = [
  { match: ['MINNEAPOLIS', 'KMSP', 'MSP'], agency: 'Minneapolis Approach', freq: '126.95 / 121.2 MHz' },
  { match: ['CHICAGO', 'KORD', 'ORD', 'MDW'], agency: 'Chicago Approach', freq: '119.0 / 125.0 MHz' },
  { match: ['DENVER', 'KDEN', 'DEN'], agency: 'Denver Approach', freq: '120.35 / 128.25 MHz' },
  { match: ['LOS ANGELES', 'KLAX', 'LAX', 'SOCAL'], agency: 'SoCal Approach', freq: '124.3 / 125.2 MHz' },
  { match: ['NEW YORK', 'KJFK', 'JFK', 'KLGA', 'KEWR'], agency: 'New York Approach', freq: '125.7 / 132.4 MHz' },
  { match: ['SAN FRANCISCO', 'KSFO', 'SFO', 'NORCAL'], agency: 'NorCal Approach', freq: '120.9 / 134.5 MHz' },
  { match: ['SEATTLE', 'KSEA', 'SEA'], agency: 'Seattle Approach', freq: '120.1 / 125.6 MHz' },
  { match: ['ATLANTA', 'KATL', 'ATL'], agency: 'Atlanta Approach', freq: '126.9 / 127.9 MHz' },
  { match: ['DALLAS', 'DFW', 'KDFW'], agency: 'Regional Approach', freq: '119.87 / 124.3 MHz' },
  { match: ['BOSTON', 'KBOS', 'BOS'], agency: 'Boston Approach', freq: '120.6 / 127.2 MHz' },
  { match: ['MIAMI', 'KMIA', 'MIA'], agency: 'Miami Approach', freq: '119.45 / 124.85 MHz' },
  { match: ['PHOENIX', 'KPHX', 'PHX'], agency: 'Phoenix Approach', freq: '120.7 / 124.1 MHz' },
  { match: ['LAS VEGAS', 'KLAS', 'LAS'], agency: 'Las Vegas Approach', freq: '118.4 / 125.0 MHz' },
];

function lookupAgencyAndFreq(
  name: string,
  cls: AirspaceClass,
  isSua: boolean,
  contAgent: unknown,
  airport: Airport
): { controllingAgency: string; frequency: string } {
  const upperName = name.toUpperCase();
  const apCity = airport.city.split(',')[0]?.trim().toUpperCase() || '';
  const hit = KNOWN_APPROACH_FREQS.find(
    (entry) =>
      entry.match.some((m) => upperName.includes(m)) ||
      (apCity && upperName.includes(apCity))
  );
  if (isSua) {
    return {
      controllingAgency: String(contAgent || hit?.agency || 'ARTCC Center').trim(),
      frequency: hit?.freq ?? 'See Sectional / Chart Supp.',
    };
  }
  if (cls === 'B' || cls === 'C') {
    return {
      controllingAgency: hit?.agency ?? `${name} Approach`,
      frequency: hit?.freq ?? 'See Chart Supplement',
    };
  }
  if (cls === 'D') {
    const towerHit = KNOWN_TOWER_FREQS.find((t) =>
      t.match.some((m) => upperName.includes(m))
    );
    return {
      controllingAgency:
        towerHit?.agency ?? `${name.replace(/\s+CLASS\s+D.*$/i, '')} Tower`,
      frequency: towerHit?.freq ?? 'See Chart Supplement',
    };
  }
  return {
    controllingAgency: hit?.agency ?? 'No ATC Req. (VFR) / Center',
    frequency: hit?.freq ?? '121.5 / CTAF',
  };
}

export async function fetchAirspaceForAirport(
  airport: Airport,
  radiusNm = 35,
  preferLive = true
): Promise<{ volumes: AirspaceVolume[]; sourceLabel: string }> {
  if (!preferLive) {
    return {
      volumes: buildSampleAirspace(airport),
      sourceLabel: 'Built-in Sample',
    };
  }

  const dLat = radiusNm / 60;
  const dLon = radiusNm / (60 * Math.max(0.15, Math.cos((airport.lat * Math.PI) / 180)));
  const bbox = `${airport.lon - dLon},${airport.lat - dLat},${airport.lon + dLon},${airport.lat + dLat}`;

  const commonParams = {
    geometry: bbox,
    geometryType: 'esriGeometryEnvelope',
    inSR: '4326',
    spatialRel: 'esriSpatialRelIntersects',
    outSR: '4326',
    returnGeometry: 'true',
    resultRecordCount: '120',
    f: 'geojson',
  };

  try {
    const [classRes, suaRes] = await Promise.all([
      fetch(
        `${FAA_CLASS_AIRSPACE_URL}?${new URLSearchParams({
          ...commonParams,
          outFields: 'NAME,CLASS,LOWER_VAL,UPPER_VAL,LOWER_UOM,UPPER_UOM,LOWER_CODE,UPPER_CODE',
        })}`,
        { signal: AbortSignal.timeout(6000) }
      ),
      fetch(
        `${FAA_SUA_URL}?${new URLSearchParams({
          ...commonParams,
          outFields: 'NAME,TYPE_CODE,LOWER_VAL,UPPER_VAL,LOWER_UOM,UPPER_UOM,CONT_AGENT',
        })}`,
        { signal: AbortSignal.timeout(6000) }
      ).catch(() => null),
      loadOurAirportsFrequencies().catch(() => false),
    ]);

    if (!classRes.ok) {
      throw new Error(`FAA status ${classRes.status}`);
    }

    const classJson = await classRes.json();
    const suaJson = suaRes && suaRes.ok ? await suaRes.json() : { features: [] };
    const volumes: AirspaceVolume[] = [];

    const parseFeatures = (features: any[], isSua: boolean) => {
      features.forEach((feat, idx) => {
        const p = feat.properties ?? {};
        const cls = mapFaaClass(p.CLASS, p.TYPE_CODE);
        if (!cls) return;
        const floorFt = parseAltFt(p.LOWER_VAL, p.LOWER_UOM, airport.elevationFt);
        let ceilingFt = parseAltFt(p.UPPER_VAL, p.UPPER_UOM, 18000);
        if (ceilingFt <= floorFt) ceilingFt = floorFt + 2000;
        const name = String(p.NAME || `Class ${cls}`);
        const { controllingAgency, frequency } =
          resolveOurAirportsFrequency(name, cls, isSua, p.CONT_AGENT, airport) ??
          lookupAgencyAndFreq(name, cls, isSua, p.CONT_AGENT, airport);
        const rings = extractRings(feat.geometry);
        rings.forEach((ring, rIdx) => {
          if (ring.length < 3) return;
          volumes.push({
            id: `${isSua ? 'SUA' : 'CLS'}-${cls}-${idx}-${rIdx}`,
            name,
            airspaceClass: cls,
            floorFt,
            ceilingFt,
            floorLabel: floorFt === 0 ? 'SFC' : `${Math.round(floorFt).toLocaleString()}'`,
            ceilingLabel: `${Math.round(ceilingFt).toLocaleString()}'`,
            polygon: ring,
            source: 'FAA',
            controllingAgency,
            frequency,
          });
        });
      });
    };

    parseFeatures(classJson.features ?? [], false);
    parseFeatures(suaJson.features ?? [], true);

    if (volumes.length > 0) {
      return { volumes, sourceLabel: 'FAA Live NASR' };
    }
  } catch {
    // Fall back gracefully to built-in sample
  }

  return {
    volumes: buildSampleAirspace(airport),
    sourceLabel: 'Built-in Sample (Offline Fallback)',
  };
}
