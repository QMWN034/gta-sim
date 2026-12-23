export type VehicleId = 'coupe' | 'sedan' | 'civic' | 'suv' | 'gwagon' | 'rav4' | 'van' | 'taxi';

export interface VehicleSpec {
  id: VehicleId;
  label: string;
  brand: string;
  bodyStyle: 'coupe' | 'ev_suv' | 'sedan' | 'pickup' | 'box_suv' | 'compact_suv' | 'minivan' | 'taxi';
  width: number;
  height: number;
  length: number;
  accentColor: string;
  maxSpeedKmh: number;
  accel: number;
  category: string;
}

export const PLAYER_VEHICLES: Record<VehicleId, VehicleSpec> = {
  coupe: {
    id: 'coupe',
    label: 'Bavaria M3',
    brand: 'Bavaria',
    bodyStyle: 'coupe',
    width: 1.94,
    height: 1.38,
    length: 4.58,
    accentColor: '#2563eb',
    maxSpeedKmh: 220,
    accel: 18.5,
    category: 'Sport Coupe',
  },
  sedan: {
    id: 'sedan',
    label: 'Telsa Model Y',
    brand: 'Telsa',
    bodyStyle: 'ev_suv',
    width: 1.98,
    height: 1.62,
    length: 4.75,
    accentColor: '#e2e8f0',
    maxSpeedKmh: 202,
    accel: 21.5,
    category: 'EV Crossover',
  },
  civic: {
    id: 'civic',
    label: 'Hondu Civic R',
    brand: 'Hondu',
    bodyStyle: 'sedan',
    width: 1.9,
    height: 1.42,
    length: 4.62,
    accentColor: '#dc2626',
    maxSpeedKmh: 208,
    accel: 17.5,
    category: 'Toronto Classic',
  },
  suv: {
    id: 'suv',
    label: 'Forde F-150',
    brand: 'Forde',
    bodyStyle: 'pickup',
    width: 2.14,
    height: 1.94,
    length: 5.45,
    accentColor: '#b91c1c',
    maxSpeedKmh: 178,
    accel: 15,
    category: 'Crew Pickup',
  },
  gwagon: {
    id: 'gwagon',
    label: 'Merc G-Class',
    brand: 'Merc',
    bodyStyle: 'box_suv',
    width: 2.04,
    height: 1.96,
    length: 4.82,
    accentColor: '#181c24',
    maxSpeedKmh: 196,
    accel: 19.2,
    category: 'Yorkville SUV',
  },
  rav4: {
    id: 'rav4',
    label: 'Toyoda RAV4',
    brand: 'Toyoda',
    bodyStyle: 'compact_suv',
    width: 1.94,
    height: 1.69,
    length: 4.6,
    accentColor: '#475569',
    maxSpeedKmh: 185,
    accel: 14.8,
    category: 'GTA Daily',
  },
  van: {
    id: 'van',
    label: 'Toyoda Sienna',
    brand: 'Toyoda',
    bodyStyle: 'minivan',
    width: 2.02,
    height: 1.84,
    length: 5.14,
    accentColor: '#0d9488',
    maxSpeedKmh: 168,
    accel: 13.8,
    category: 'Family Van',
  },
  taxi: {
    id: 'taxi',
    label: 'Beck Taxi',
    brand: 'Beck',
    bodyStyle: 'taxi',
    width: 1.9,
    height: 1.48,
    length: 4.72,
    accentColor: '#f97316',
    maxSpeedKmh: 188,
    accel: 15.8,
    category: 'Downtown Cab',
  },
};

export const VEHICLE_ORDER: VehicleId[] = [
  'coupe',
  'sedan',
  'civic',
  'gwagon',
  'rav4',
  'suv',
  'van',
  'taxi',
];
