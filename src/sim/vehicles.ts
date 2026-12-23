export type VehicleId =
  | 'bmw'
  | 'honda'
  | 'toyota'
  | 'volvo'
  | 'vw'
  | 'ford'
  | 'sienna'
  | 'taxi';

export interface VehicleSpec {
  id: VehicleId;
  label: string;
  brand: 'BMW' | 'Honda' | 'Toyota' | 'Volvo' | 'Volkswagen' | 'Ford' | 'Beck';
  bodyStyle:
    | 'bmw_sedan'
    | 'honda_sedan'
    | 'toyota_suv'
    | 'volvo_suv'
    | 'vw_hatch'
    | 'pickup'
    | 'minivan'
    | 'taxi';
  width: number;
  height: number;
  length: number;
  accentColor: string;
  maxSpeedKmh: number;
  accel: number;
  category: string;
}

export const PLAYER_VEHICLES: Record<VehicleId, VehicleSpec> = {
  bmw: {
    id: 'bmw',
    label: 'BMW M340i',
    brand: 'BMW',
    bodyStyle: 'bmw_sedan',
    width: 1.92,
    height: 1.43,
    length: 4.71,
    accentColor: '#1d4ed8',
    maxSpeedKmh: 225,
    accel: 19.5,
    category: 'Sport Sedan',
  },
  honda: {
    id: 'honda',
    label: 'Honda Civic Touring',
    brand: 'Honda',
    bodyStyle: 'honda_sedan',
    width: 1.88,
    height: 1.42,
    length: 4.66,
    accentColor: '#dc2626',
    maxSpeedKmh: 204,
    accel: 17.5,
    category: 'Daily Sedan',
  },
  toyota: {
    id: 'toyota',
    label: 'Toyota RAV4 XSE',
    brand: 'Toyota',
    bodyStyle: 'toyota_suv',
    width: 1.94,
    height: 1.69,
    length: 4.62,
    accentColor: '#e2e8f0',
    maxSpeedKmh: 190,
    accel: 16.0,
    category: 'Hybrid SUV',
  },
  volvo: {
    id: 'volvo',
    label: 'Volvo XC60',
    brand: 'Volvo',
    bodyStyle: 'volvo_suv',
    width: 1.98,
    height: 1.66,
    length: 4.72,
    accentColor: '#0f766e',
    maxSpeedKmh: 200,
    accel: 17.2,
    category: 'Luxury SUV',
  },
  vw: {
    id: 'vw',
    label: 'VW Golf R',
    brand: 'Volkswagen',
    bodyStyle: 'vw_hatch',
    width: 1.88,
    height: 1.46,
    length: 4.32,
    accentColor: '#0284c7',
    maxSpeedKmh: 216,
    accel: 18.8,
    category: 'Hot Hatch',
  },
  ford: {
    id: 'ford',
    label: 'Ford F-150',
    brand: 'Ford',
    bodyStyle: 'pickup',
    width: 2.12,
    height: 1.92,
    length: 5.4,
    accentColor: '#991b1b',
    maxSpeedKmh: 180,
    accel: 15.2,
    category: 'Crew Pickup',
  },
  sienna: {
    id: 'sienna',
    label: 'Toyota Sienna',
    brand: 'Toyota',
    bodyStyle: 'minivan',
    width: 2.0,
    height: 1.78,
    length: 5.1,
    accentColor: '#334155',
    maxSpeedKmh: 174,
    accel: 14.0,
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
    accentColor: '#f59e0b',
    maxSpeedKmh: 188,
    accel: 15.8,
    category: 'Downtown Cab',
  },
};

/** The 4 personal gold-halo cars parked in downtown parking lots ready to drive! */
export const PERSONAL_CAR_IDS: VehicleId[] = ['bmw', 'honda', 'toyota', 'volvo'];

export const VEHICLE_ORDER: VehicleId[] = [
  'bmw',
  'honda',
  'toyota',
  'volvo',
  'vw',
  'ford',
  'sienna',
  'taxi',
];
