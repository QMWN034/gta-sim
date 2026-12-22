export type VehicleId = 'coupe' | 'sedan' | 'suv' | 'van';

export interface VehicleSpec {
  id: VehicleId;
  label: string;
  brand: string;
  width: number;
  height: number;
  length: number;
  accentColor: string;
  maxSpeedKmh: number;
  accel: number;
}

export const PLAYER_VEHICLES: Record<VehicleId, VehicleSpec> = {
  coupe: {
    id: 'coupe',
    label: 'Bavaria M3',
    brand: 'Bavaria',
    width: 1.94,
    height: 1.38,
    length: 4.58,
    accentColor: '#2563eb',
    maxSpeedKmh: 215,
    accel: 18,
  },
  sedan: {
    id: 'sedan',
    label: 'Telsa Y',
    brand: 'Telsa',
    width: 1.98,
    height: 1.62,
    length: 4.75,
    accentColor: '#e2e8f0',
    maxSpeedKmh: 195,
    accel: 21,
  },
  suv: {
    id: 'suv',
    label: 'Forde F-150',
    brand: 'Forde',
    width: 2.14,
    height: 1.94,
    length: 5.45,
    accentColor: '#b91c1c',
    maxSpeedKmh: 175,
    accel: 15,
  },
  van: {
    id: 'van',
    label: 'Toyoda Van',
    brand: 'Toyoda',
    width: 2.02,
    height: 1.84,
    length: 5.12,
    accentColor: '#0d9488',
    maxSpeedKmh: 165,
    accel: 13.5,
  },
};
