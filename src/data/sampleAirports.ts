import type { Airport, AirspaceVolume, Waypoint } from '../types/airspace';
import { circlePolygon, offsetLatLon, sectorRingPolygon } from '../utils/geo';

export const SAMPLE_AIRPORTS: Airport[] = [
  {
    icao: 'KORD',
    iata: 'ORD',
    name: "Chicago O'Hare International",
    city: 'Chicago, IL',
    lat: 41.9742,
    lon: -87.9073,
    elevationFt: 680,
    runways: [
      { id: '10L/28R', headingDeg: 93, lengthFt: 13000, widthFt: 200, offsetXNm: 0, offsetZNm: 0.3 },
      { id: '10C/28C', headingDeg: 93, lengthFt: 10801, widthFt: 200, offsetXNm: -0.1, offsetZNm: 0.55 },
      { id: '9R/27L', headingDeg: 93, lengthFt: 11260, widthFt: 200, offsetXNm: 0.1, offsetZNm: -0.4 },
      { id: '9C/27C', headingDeg: 93, lengthFt: 11245, widthFt: 200, offsetXNm: 0, offsetZNm: -0.65 },
      { id: '4L/22R', headingDeg: 43, lengthFt: 7500, widthFt: 150, offsetXNm: -0.5, offsetZNm: -0.2 },
      { id: '4R/22L', headingDeg: 43, lengthFt: 8075, widthFt: 150, offsetXNm: 0.55, offsetZNm: 0.2 },
    ],
  },
  {
    icao: 'KDEN',
    iata: 'DEN',
    name: 'Denver International',
    city: 'Denver, CO',
    lat: 39.8561,
    lon: -104.6737,
    elevationFt: 5434,
    runways: [
      { id: '16R/34L', headingDeg: 171, lengthFt: 16000, widthFt: 200, offsetXNm: -0.6, offsetZNm: 0 },
      { id: '16L/34R', headingDeg: 171, lengthFt: 12000, widthFt: 150, offsetXNm: -0.35, offsetZNm: 0.1 },
      { id: '17R/35L', headingDeg: 171, lengthFt: 12000, widthFt: 150, offsetXNm: 0.55, offsetZNm: 0.1 },
      { id: '17L/35R', headingDeg: 171, lengthFt: 12000, widthFt: 150, offsetXNm: 0.85, offsetZNm: 0.2 },
      { id: '8/26', headingDeg: 81, lengthFt: 12000, widthFt: 150, offsetXNm: 0.3, offsetZNm: -0.65 },
      { id: '7/25', headingDeg: 81, lengthFt: 12000, widthFt: 150, offsetXNm: -0.4, offsetZNm: 0.65 },
    ],
  },
  {
    icao: 'KLAX',
    iata: 'LAX',
    name: 'Los Angeles International',
    city: 'Los Angeles, CA',
    lat: 33.9416,
    lon: -118.4085,
    elevationFt: 128,
    runways: [
      { id: '24R/6L', headingDeg: 70, lengthFt: 8926, widthFt: 150, offsetXNm: 0, offsetZNm: -0.35 },
      { id: '24L/6R', headingDeg: 70, lengthFt: 10885, widthFt: 150, offsetXNm: 0.05, offsetZNm: -0.22 },
      { id: '25R/7L', headingDeg: 70, lengthFt: 12923, widthFt: 150, offsetXNm: 0, offsetZNm: 0.25 },
      { id: '25L/7R', headingDeg: 70, lengthFt: 11095, widthFt: 200, offsetXNm: 0.05, offsetZNm: 0.38 },
    ],
  },
  {
    icao: 'KJFK',
    iata: 'JFK',
    name: 'John F. Kennedy International',
    city: 'New York, NY',
    lat: 40.6413,
    lon: -73.7781,
    elevationFt: 13,
    runways: [
      { id: '13R/31L', headingDeg: 134, lengthFt: 14511, widthFt: 200, offsetXNm: -0.1, offsetZNm: 0.2 },
      { id: '13L/31R', headingDeg: 134, lengthFt: 10000, widthFt: 150, offsetXNm: 0.3, offsetZNm: -0.25 },
      { id: '4L/22R', headingDeg: 44, lengthFt: 12079, widthFt: 200, offsetXNm: -0.15, offsetZNm: -0.1 },
      { id: '4R/22L', headingDeg: 44, lengthFt: 8400, widthFt: 200, offsetXNm: 0.25, offsetZNm: 0.25 },
    ],
  },
  {
    icao: 'KSFO',
    iata: 'SFO',
    name: 'San Francisco International',
    city: 'San Francisco, CA',
    lat: 37.6213,
    lon: -122.379,
    elevationFt: 13,
    runways: [
      { id: '28R/10L', headingDeg: 118, lengthFt: 11870, widthFt: 200, offsetXNm: 0, offsetZNm: -0.06 },
      { id: '28L/10R', headingDeg: 118, lengthFt: 11381, widthFt: 200, offsetXNm: 0, offsetZNm: 0.07 },
      { id: '1R/19L', headingDeg: 28, lengthFt: 8650, widthFt: 200, offsetXNm: 0.08, offsetZNm: 0 },
      { id: '1L/19R', headingDeg: 28, lengthFt: 7650, widthFt: 200, offsetXNm: -0.06, offsetZNm: 0 },
    ],
  },
  {
    icao: 'KSEA',
    iata: 'SEA',
    name: 'Seattle-Tacoma International',
    city: 'Seattle, WA',
    lat: 47.4502,
    lon: -122.3088,
    elevationFt: 433,
    runways: [
      { id: '16L/34R', headingDeg: 180, lengthFt: 11900, widthFt: 150, offsetXNm: 0.12, offsetZNm: 0 },
      { id: '16C/34C', headingDeg: 180, lengthFt: 9426, widthFt: 150, offsetXNm: 0, offsetZNm: 0 },
      { id: '16R/34L', headingDeg: 180, lengthFt: 8500, widthFt: 150, offsetXNm: -0.22, offsetZNm: 0 },
    ],
  },
];

const AIRPORT_COMMS: Record<string, { app: string; appFreq: string; twr: string; twrFreq: string }> = {
  KORD: { app: 'Chicago Approach', appFreq: '119.0 / 125.0 MHz', twr: "O'Hare Tower", twrFreq: '120.75 MHz' },
  KDEN: { app: 'Denver Approach', appFreq: '120.35 / 128.25 MHz', twr: 'Denver Tower', twrFreq: '132.35 MHz' },
  KLAX: { app: 'SoCal Approach', appFreq: '124.3 / 125.2 MHz', twr: 'LAX Tower', twrFreq: '120.95 MHz' },
  KJFK: { app: 'New York Approach', appFreq: '125.7 / 132.4 MHz', twr: 'Kennedy Tower', twrFreq: '119.1 MHz' },
  KSFO: { app: 'NorCal Approach', appFreq: '120.9 / 134.5 MHz', twr: 'San Francisco Tower', twrFreq: '120.5 MHz' },
  KSEA: { app: 'Seattle Approach', appFreq: '120.1 / 125.6 MHz', twr: 'Seattle Tower', twrFreq: '119.9 MHz' },
};

export function buildSampleAirspace(airport: Airport): AirspaceVolume[] {
  const { lat, lon, elevationFt, icao } = airport;
  const base = Math.round(elevationFt / 100) * 100;
  const topB = Math.max(10000, base + 7000);
  const comms = AIRPORT_COMMS[icao] ?? {
    app: `${icao} Approach`,
    appFreq: 'Check Sectional',
    twr: `${icao} Tower`,
    twrFreq: 'Check Chart Supplement',
  };

  const volumes: AirspaceVolume[] = [
    {
      id: `${icao}-B-CORE`,
      name: `${icao} Class B Surface Core`,
      airspaceClass: 'B',
      floorFt: base,
      ceilingFt: topB,
      floorLabel: 'SFC',
      ceilingLabel: `${topB.toLocaleString()}'`,
      polygon: circlePolygon(lat, lon, 5, 48),
      source: 'Sample',
      controllingAgency: comms.twr,
      frequency: comms.twrFreq,
    },
    {
      id: `${icao}-B-INNER`,
      name: `${icao} Class B Inner Shelf`,
      airspaceClass: 'B',
      floorFt: base + 1900,
      ceilingFt: topB,
      floorLabel: `${(base + 1900).toLocaleString()}'`,
      ceilingLabel: `${topB.toLocaleString()}'`,
      polygon: sectorRingPolygon(lat, lon, 5, 10, 0, 360, 48),
      source: 'Sample',
      controllingAgency: comms.app,
      frequency: comms.appFreq,
    },
    {
      id: `${icao}-B-MID-E`,
      name: `${icao} Class B Mid East`,
      airspaceClass: 'B',
      floorFt: base + 3000,
      ceilingFt: topB,
      floorLabel: `${(base + 3000).toLocaleString()}'`,
      ceilingLabel: `${topB.toLocaleString()}'`,
      polygon: sectorRingPolygon(lat, lon, 10, 20, 30, 150, 24),
      source: 'Sample',
      controllingAgency: comms.app,
      frequency: comms.appFreq,
    },
    {
      id: `${icao}-B-MID-W`,
      name: `${icao} Class B Mid West`,
      airspaceClass: 'B',
      floorFt: base + 3000,
      ceilingFt: topB,
      floorLabel: `${(base + 3000).toLocaleString()}'`,
      ceilingLabel: `${topB.toLocaleString()}'`,
      polygon: sectorRingPolygon(lat, lon, 10, 20, 210, 330, 24),
      source: 'Sample',
      controllingAgency: comms.app,
      frequency: comms.appFreq,
    },
    {
      id: `${icao}-B-OUTER`,
      name: `${icao} Class B Outer Veil`,
      airspaceClass: 'B',
      floorFt: base + 4000,
      ceilingFt: topB,
      floorLabel: `${(base + 4000).toLocaleString()}'`,
      ceilingLabel: `${topB.toLocaleString()}'`,
      polygon: sectorRingPolygon(lat, lon, 20, 30, 0, 360, 48),
      source: 'Sample',
      controllingAgency: comms.app,
      frequency: comms.appFreq,
    },
  ];

  // Satellite Class D airport
  const [satLon, satLat] = offsetLatLon(lat, lon, 14, 135);
  volumes.push({
    id: `${icao}-D-SAT`,
    name: `${icao} Satellite Class D`,
    airspaceClass: 'D',
    floorFt: base,
    ceilingFt: base + 2500,
    floorLabel: 'SFC',
    ceilingLabel: `${(base + 2500).toLocaleString()}'`,
    polygon: circlePolygon(satLat, satLon, 4.2, 32),
    source: 'Sample',
    controllingAgency: `${icao} Satellite Tower`,
    frequency: '118.4 MHz (sample)',
  });

  // Nearby Class C shelf
  const [cLon, cLat] = offsetLatLon(lat, lon, 22, 310);
  volumes.push({
    id: `${icao}-C-SAT`,
    name: `Regional Class C`,
    airspaceClass: 'C',
    floorFt: base + 1200,
    ceilingFt: base + 4000,
    floorLabel: `${(base + 1200).toLocaleString()}'`,
    ceilingLabel: `${(base + 4000).toLocaleString()}'`,
    polygon: circlePolygon(cLat, cLon, 6, 36),
    source: 'Sample',
    controllingAgency: 'Regional Approach',
    frequency: '124.9 MHz (sample)',
  });

  // Class E transition area
  const [eLon, eLat] = offsetLatLon(lat, lon, 18, 45);
  volumes.push({
    id: `${icao}-E-TRANS`,
    name: `Class E Transition`,
    airspaceClass: 'E',
    floorFt: base + 700,
    ceilingFt: base + 4000,
    floorLabel: `${(base + 700).toLocaleString()}'`,
    ceilingLabel: `${(base + 4000).toLocaleString()}'`,
    polygon: circlePolygon(eLat, eLon, 5.5, 32),
    source: 'Sample',
    controllingAgency: comms.app,
    frequency: comms.appFreq,
  });

  // Special Use Airspace (MOA)
  const [moaLon, moaLat] = offsetLatLon(lat, lon, 24, 215);
  volumes.push({
    id: `${icao}-MOA-1`,
    name: `Practice MOA Alpha`,
    airspaceClass: 'MOA',
    floorFt: base + 2000,
    ceilingFt: topB + 2000,
    floorLabel: `${(base + 2000).toLocaleString()}'`,
    ceilingLabel: `${(topB + 2000).toLocaleString()}'`,
    polygon: [
      offsetLatLon(moaLat, moaLon, 6, 350),
      offsetLatLon(moaLat, moaLon, 7, 70),
      offsetLatLon(moaLat, moaLon, 6, 160),
      offsetLatLon(moaLat, moaLon, 5, 250),
    ],
    source: 'Sample',
    controllingAgency: 'ARTCC Center',
    frequency: '121.5 / Check Sectional',
  });

  // TFR / Restricted area
  const [tfrLon, tfrLat] = offsetLatLon(lat, lon, 16, 20);
  volumes.push({
    id: `${icao}-TFR-1`,
    name: `Stadium / Event TFR`,
    airspaceClass: 'TFR',
    floorFt: base,
    ceilingFt: base + 3000,
    floorLabel: 'SFC',
    ceilingLabel: `${(base + 3000).toLocaleString()}'`,
    polygon: circlePolygon(tfrLat, tfrLon, 3.0, 32),
    source: 'Sample',
    controllingAgency: comms.app,
    frequency: comms.appFreq,
  });

  return volumes;
}

export function buildSampleFlightPlan(airport: Airport): Waypoint[] {
  const { lat, lon, elevationFt, icao } = airport;
  const base = Math.round(elevationFt / 100) * 100;
  const [w1Lon, w1Lat] = offsetLatLon(lat, lon, 24, 245);
  const [w2Lon, w2Lat] = offsetLatLon(lat, lon, 11, 215);
  const [w3Lon, w3Lat] = offsetLatLon(lat, lon, 6, 130);
  const [w4Lon, w4Lat] = offsetLatLon(lat, lon, 18, 65);
  const [w5Lon, w5Lat] = offsetLatLon(lat, lon, 27, 45);

  return [
    { id: 'wp-1', name: `${icao}-IN`, lat: w1Lat, lon: w1Lon, altFt: base + 5500 },
    { id: 'wp-2', name: 'FIX-SW', lat: w2Lat, lon: w2Lon, altFt: base + 4200 },
    { id: 'wp-3', name: 'FINAL', lat: w3Lat, lon: w3Lon, altFt: base + 2200 },
    { id: 'wp-4', name: 'DEP-NE', lat: w4Lat, lon: w4Lon, altFt: base + 4800 },
    { id: 'wp-5', name: 'CRUISE', lat: w5Lat, lon: w5Lon, altFt: base + 8500 },
  ];
}
