import type { Airport, AirspaceClass } from '../types/airspace';

const AIRPORTS_CSV_URL =
  'https://davidmegginson.github.io/ourairports-data/airports.csv';
const FREQS_CSV_URL =
  'https://davidmegginson.github.io/ourairports-data/airport-frequencies.csv';

interface FreqRecord {
  type: string;
  description: string;
  freqMhz: string;
}

interface AirportIndexEntry {
  ident: string;
  nameUpper: string;
  cityUpper: string;
  lat: number;
  lon: number;
}

let loadPromise: Promise<boolean> | null = null;
let airportEntries: AirportIndexEntry[] = [];
const freqMap = new Map<string, FreqRecord[]>();

function parseCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      out.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur);
  return out;
}

export async function loadOurAirportsFrequencies(): Promise<boolean> {
  if (loadPromise) return loadPromise;
  loadPromise = (async () => {
    try {
      const [apRes, frRes] = await Promise.all([
        fetch(AIRPORTS_CSV_URL, { signal: AbortSignal.timeout(12000) }),
        fetch(FREQS_CSV_URL, { signal: AbortSignal.timeout(12000) }),
      ]);
      if (!apRes.ok || !frRes.ok) return false;

      const [apText, frText] = await Promise.all([apRes.text(), frRes.text()]);

      const apLines = apText.split(/\r?\n/);
      const parsedAirports: AirportIndexEntry[] = [];
      for (let i = 1; i < apLines.length; i++) {
        const line = apLines[i];
        if (!line) continue;
        const cols = parseCsvLine(line);
        const type = cols[2] ?? '';
        if (type === 'closed' || type === 'heliport' || type === 'balloonport') continue;
        const isoCountry = cols[8] ?? '';
        if (isoCountry !== 'US') continue;
        const ident = (cols[1] ?? '').toUpperCase();
        const nameUpper = (cols[3] ?? '').toUpperCase();
        const lat = Number.parseFloat(cols[4] ?? '');
        const lon = Number.parseFloat(cols[5] ?? '');
        const cityUpper = (cols[10] ?? '').toUpperCase();
        if (!ident || Number.isNaN(lat) || Number.isNaN(lon)) continue;
        parsedAirports.push({ ident, nameUpper, cityUpper, lat, lon });
      }
      airportEntries = parsedAirports;

      const frLines = frText.split(/\r?\n/);
      freqMap.clear();
      for (let i = 1; i < frLines.length; i++) {
        const line = frLines[i];
        if (!line) continue;
        const cols = parseCsvLine(line);
        const ident = (cols[2] ?? '').toUpperCase();
        const type = (cols[3] ?? '').toUpperCase();
        const description = (cols[4] ?? '').trim();
        const freqMhz = (cols[5] ?? '').trim();
        if (!ident || !freqMhz) continue;
        let list = freqMap.get(ident);
        if (!list) {
          list = [];
          freqMap.set(ident, list);
        }
        list.push({ type, description, freqMhz });
      }
      return freqMap.size > 0;
    } catch {
      return false;
    }
  })();
  return loadPromise;
}

const STOP_WORDS = new Set([
  'CLASS',
  'AIRPORT',
  'INTL',
  'INTERNATIONAL',
  'REGIONAL',
  'MUNICIPAL',
  'COUNTY',
  'FIELD',
  'MEMORIAL',
  'EXEC',
  'EXECUTIVE',
  'AIRSPACE',
  'AREA',
  'MOA',
  'THE',
  'AND',
  'OF',
]);

function formatFreqs(records: FreqRecord[]): string {
  const unique = Array.from(new Set(records.map((r) => r.freqMhz))).slice(0, 2);
  return unique.length > 0 ? `${unique.join(' / ')} MHz` : '';
}

export function resolveOurAirportsFrequency(
  airspaceName: string,
  cls: AirspaceClass,
  isSua: boolean,
  contAgent: unknown,
  origin: Airport
): { controllingAgency: string; frequency: string } | null {
  if (freqMap.size === 0 || airportEntries.length === 0) return null;

  const cleanName = airspaceName
    .toUpperCase()
    .replace(/[^A-Z0-9\s]/g, ' ')
    .trim();
  const tokens = cleanName
    .split(/\s+/)
    .filter((t) => t.length >= 3 && !STOP_WORDS.has(t));

  if (isSua) {
    const centerFreqs = (freqMap.get(origin.icao.toUpperCase()) ?? []).filter(
      (f) => f.type === 'CNTR' || f.type === 'APP' || f.type === 'FSS'
    );
    if (centerFreqs.length > 0) {
      return {
        controllingAgency: String(contAgent || centerFreqs[0].description || 'ARTCC Center').trim(),
        frequency: formatFreqs(centerFreqs),
      };
    }
    return null;
  }

  // Find candidate airports within ~1.2 degrees (~70 NM) of centered airport
  let bestIdent = '';
  let bestScore = 0;

  if (cls === 'B' || cls === 'C') {
    const originFreqs = freqMap.get(origin.icao.toUpperCase()) ?? [];
    const appRecs = originFreqs.filter(
      (f) => f.type === 'APP' || f.type === 'A/D' || f.type === 'APCH'
    );
    const originCity = origin.city.split(',')[0]?.trim().toUpperCase() ?? '';
    if (
      appRecs.length > 0 &&
      (cleanName.includes(origin.icao.slice(1)) || (originCity && cleanName.includes(originCity)))
    ) {
      return {
        controllingAgency: appRecs[0].description || `${origin.icao} Approach`,
        frequency: formatFreqs(appRecs),
      };
    }
  }

  for (const ap of airportEntries) {
    if (Math.abs(ap.lat - origin.lat) > 1.2 || Math.abs(ap.lon - origin.lon) > 1.5) continue;
    const freqs = freqMap.get(ap.ident);
    if (!freqs || freqs.length === 0) continue;

    let score = 0;
    for (const tok of tokens) {
      if (ap.nameUpper.includes(tok)) score += 3;
      else if (ap.cityUpper.includes(tok)) score += 1;
    }
    if (ap.ident.length === 4 && cleanName.includes(ap.ident)) score += 6;
    if (score > bestScore) {
      bestScore = score;
      bestIdent = ap.ident;
    }
  }

  if (!bestIdent || bestScore < 3) return null;
  const recs = freqMap.get(bestIdent) ?? [];
  const preferredTypes =
    cls === 'D' ? ['TWR', 'CTAF', 'UNIC'] : ['APP', 'A/D', 'APCH', 'TWR'];

  for (const t of preferredTypes) {
    const matched = recs.filter((r) => r.type === t);
    if (matched.length > 0) {
      const agency =
        matched[0].description ||
        `${bestIdent} ${t === 'TWR' ? 'Tower' : 'Approach'}`;
      return {
        controllingAgency: agency,
        frequency: formatFreqs(matched),
      };
    }
  }

  return null;
}
