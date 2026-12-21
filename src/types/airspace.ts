export type AirspaceClass =
  | 'B'
  | 'C'
  | 'D'
  | 'E'
  | 'RESTRICTED'
  | 'PROHIBITED'
  | 'MOA'
  | 'TFR'
  | 'WARNING';

export interface Runway {
  id: string;
  headingDeg: number;
  lengthFt: number;
  widthFt: number;
  offsetXNm?: number;
  offsetZNm?: number;
}

export interface Airport {
  icao: string;
  iata?: string;
  name: string;
  city: string;
  lat: number;
  lon: number;
  elevationFt: number;
  runways: Runway[];
}

export interface AirspaceVolume {
  id: string;
  name: string;
  airspaceClass: AirspaceClass;
  floorFt: number;
  ceilingFt: number;
  floorLabel: string;
  ceilingLabel: string;
  polygon: [number, number][]; // [lon, lat]
  source: 'FAA' | 'OpenAIP' | 'Sample';
  controllingAgency?: string;
  frequency?: string;
}

export interface Waypoint {
  id: string;
  name: string;
  lat: number;
  lon: number;
  altFt: number;
}

export interface AirspaceConflict {
  airspaceId: string;
  airspaceName: string;
  airspaceClass: AirspaceClass;
  floorFt: number;
  ceilingFt: number;
  entryDistNm: number;
  exitDistNm: number;
  minAltFt: number;
  maxAltFt: number;
  controllingAgency?: string;
  frequency?: string;
}

export interface AirspaceExcursion {
  id: string;
  airspaceId: string;
  airspaceName: string;
  airspaceClass: AirspaceClass;
  distNm: number;
  lat: number;
  lon: number;
  altFt: number;
}

export interface RouteSample {
  distNm: number;
  lat: number;
  lon: number;
  altFt: number;
  activeAirspaceIds: string[];
}

export type BasemapType = 'vfrmap' | 'osm' | 'dark';

export interface LayerVisibility {
  classB: boolean;
  classC: boolean;
  classD: boolean;
  classE: boolean;
  moa: boolean;
  restricted: boolean;
  prohibited: boolean;
  warning: boolean;
  tfr: boolean;
  terrain: boolean;
  mapTiles: boolean;
  runways: boolean;
  rings: boolean;
}

export const AIRSPACE_COLORS: Record<AirspaceClass, string> = {
  B: '#3b82f6',
  C: '#d946ef',
  D: '#06b6d4',
  E: '#14b8a6',
  RESTRICTED: '#ef4444',
  PROHIBITED: '#dc2626',
  MOA: '#f59e0b',
  TFR: '#f97316',
  WARNING: '#eab308',
};

export const AIRSPACE_LABELS: Record<AirspaceClass, string> = {
  B: 'Class B',
  C: 'Class C',
  D: 'Class D',
  E: 'Class E',
  RESTRICTED: 'Restricted',
  PROHIBITED: 'Prohibited',
  MOA: 'MOA',
  TFR: 'TFR',
  WARNING: 'Warning',
};
