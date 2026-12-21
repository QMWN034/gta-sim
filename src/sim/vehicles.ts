export type VehicleId = 'coupe' | 'ev_perf' | 'sedan' | 'suv';

export interface VehicleSpec {
  id: VehicleId;
  name: string;
  accel: number;
  maxSpeed: number; // m/s
  turnRate: number;
  bodyColor: string;
  accentColor: string;
  length: number;
  width: number;
  height: number;
}

export const PLAYER_VEHICLES: Record<VehicleId, VehicleSpec> = {
  coupe: {
    id: 'coupe',
    name: '911-Style Coupe',
    accel: 19,
    maxSpeed: 54,
    turnRate: 2.35,
    bodyColor: '#d4d4d8',
    accentColor: '#18181b',
    length: 4.4,
    width: 1.9,
    height: 1.25,
  },
  ev_perf: {
    id: 'ev_perf',
    name: 'Model Y Perf',
    accel: 22,
    maxSpeed: 50,
    turnRate: 2.15,
    bodyColor: '#f8fafc',
    accentColor: '#0f172a',
    length: 4.75,
    width: 1.98,
    height: 1.6,
  },
  sedan: {
    id: 'sedan',
    name: 'City Sedan',
    accel: 14,
    maxSpeed: 42,
    turnRate: 2.0,
    bodyColor: '#64748b',
    accentColor: '#1e293b',
    length: 4.6,
    width: 1.85,
    height: 1.42,
  },
  suv: {
    id: 'suv',
    name: 'Harbour SUV',
    accel: 13,
    maxSpeed: 40,
    turnRate: 1.8,
    bodyColor: '#27272a',
    accentColor: '#52525b',
    length: 4.9,
    width: 2.02,
    height: 1.76,
  },
};

export type TimeOfDay = 'sunrise' | 'day' | 'sunset' | 'night';

export interface LightingPreset {
  sky: string;
  fog: string;
  fogDensity: number;
  sunColor: string;
  sunIntensity: number;
  sunPos: [number, number, number];
  ambientIntensity: number;
  headlightIntensity: number;
}

export const TIME_PRESETS: Record<TimeOfDay, LightingPreset> = {
  sunrise: {
    sky: '#3b2f4a',
    fog: '#c97a63',
    fogDensity: 0.0014,
    sunColor: '#ff9e6d',
    sunIntensity: 1.8,
    sunPos: [260, 95, -220],
    ambientIntensity: 0.65,
    headlightIntensity: 1.4,
  },
  day: {
    sky: '#7aa7d9',
    fog: '#b8d0e8',
    fogDensity: 0.0009,
    sunColor: '#fffbeb',
    sunIntensity: 2.6,
    sunPos: [180, 320, 140],
    ambientIntensity: 1.05,
    headlightIntensity: 0.2,
  },
  sunset: {
    sky: '#241936',
    fog: '#b85446',
    fogDensity: 0.0015,
    sunColor: '#fb7185',
    sunIntensity: 1.6,
    sunPos: [-280, 75, -180],
    ambientIntensity: 0.55,
    headlightIntensity: 2.0,
  },
  night: {
    sky: '#070b14',
    fog: '#0d1526',
    fogDensity: 0.0018,
    sunColor: '#93c5fd',
    sunIntensity: 0.55,
    sunPos: [-120, 210, -160],
    ambientIntensity: 0.35,
    headlightIntensity: 3.4,
  },
};
