export type VehicleId = 'coupe' | 'ev_perf' | 'sedan' | 'suv';
export type TimeOfDay = 'sunrise' | 'day' | 'sunset' | 'night';

export interface VehicleSpec {
  id: VehicleId;
  label: string;
  accel: number;
  maxSpeed: number;
  turnRate: number;
  length: number;
  width: number;
  height: number;
  bodyColor: string;
  accentColor: string;
}

export const PLAYER_VEHICLES: Record<VehicleId, VehicleSpec> = {
  coupe: {
    id: 'coupe',
    label: 'Sport Coupe',
    accel: 22,
    maxSpeed: 58,
    turnRate: 2.4,
    length: 4.35,
    width: 1.88,
    height: 1.26,
    bodyColor: '#e4e4e7',
    accentColor: '#18181b',
  },
  ev_perf: {
    id: 'ev_perf',
    label: 'EV Perf',
    accel: 25,
    maxSpeed: 52,
    turnRate: 2.2,
    length: 4.72,
    width: 1.96,
    height: 1.56,
    bodyColor: '#f8fafc',
    accentColor: '#0f172a',
  },
  sedan: {
    id: 'sedan',
    label: 'City Sedan',
    accel: 16,
    maxSpeed: 44,
    turnRate: 2.05,
    length: 4.58,
    width: 1.84,
    height: 1.4,
    bodyColor: '#64748b',
    accentColor: '#1e293b',
  },
  suv: {
    id: 'suv',
    label: 'SUV',
    accel: 15,
    maxSpeed: 42,
    turnRate: 1.88,
    length: 4.86,
    width: 2.0,
    height: 1.72,
    bodyColor: '#27272a',
    accentColor: '#52525b',
  },
};

export const TIME_PRESETS: Record<
  TimeOfDay,
  {
    sky: string;
    fog: string;
    fogDensity: number;
    sunColor: string;
    sunIntensity: number;
    sunPos: [number, number, number];
    ambientIntensity: number;
    headlightIntensity: number;
    windowGlow: number;
  }
> = {
  sunrise: {
    sky: '#3c2d4a',
    fog: '#c97a63',
    fogDensity: 0.001,
    sunColor: '#ff9e6d',
    sunIntensity: 1.9,
    sunPos: [280, 110, -220],
    ambientIntensity: 0.72,
    headlightIntensity: 1.4,
    windowGlow: 0.65,
  },
  day: {
    sky: '#7aa7d9',
    fog: '#bfd5ea',
    fogDensity: 0.0007,
    sunColor: '#fffbeb',
    sunIntensity: 2.7,
    sunPos: [190, 320, 150],
    ambientIntensity: 1.12,
    headlightIntensity: 0.15,
    windowGlow: 0.12,
  },
  sunset: {
    sky: '#221833',
    fog: '#b65448',
    fogDensity: 0.0012,
    sunColor: '#fb7185',
    sunIntensity: 1.75,
    sunPos: [-280, 85, -190],
    ambientIntensity: 0.62,
    headlightIntensity: 2.2,
    windowGlow: 0.75,
  },
  night: {
    sky: '#070b14',
    fog: '#0d1526',
    fogDensity: 0.0015,
    sunColor: '#93c5fd',
    sunIntensity: 0.65,
    sunPos: [-120, 210, -160],
    ambientIntensity: 0.4,
    headlightIntensity: 3.5,
    windowGlow: 1.2,
  },
};
