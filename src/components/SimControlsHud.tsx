'use client';

import type { VehicleId } from '@/sim/vehicles';

export type { VehicleId };
export type TimeOfDay = 'day' | 'sunset' | 'night';

interface Props {
  vehicleId: VehicleId;
  onSelectVehicle: (v: VehicleId) => void;
  timeOfDay: TimeOfDay;
  onSelectTime: (t: TimeOfDay) => void;
  speedKmh: number;
  speedLimit: number;
  streetName: string;
  elevationM: number;
  gear: string;
  cameraMode: string;
  showMinimap: boolean;
}

const VEHICLE_BUTTONS: Array<{ id: VehicleId; label: string }> = [
  { id: 'coupe', label: 'Bavaria M3' },
  { id: 'sedan', label: 'Telsa Y' },
  { id: 'suv', label: 'Forde F-150' },
  { id: 'van', label: 'Toyoda Van' },
];

export function SimControlsHud({
  vehicleId,
  onSelectVehicle,
  timeOfDay,
  onSelectTime,
  speedKmh,
  speedLimit,
  streetName,
  elevationM,
  gear,
  cameraMode,
  showMinimap,
}: Props) {
  const clampedKmh = Math.min(220, Math.max(0, speedKmh));
  const pct = clampedKmh / 220;
  const dashOffset = 188.5 * (1 - pct);

  return (
    <div className="pointer-events-none fixed inset-0 flex flex-col justify-between p-4 text-zinc-100">
      <div className="flex items-start justify-between gap-3">
        <div className="pointer-events-auto flex flex-wrap items-center gap-1.5 rounded-xl border border-white/10 bg-zinc-950/80 px-3 py-2 backdrop-blur">
          {VEHICLE_BUTTONS.map((v) => (
            <button
              key={v.id}
              type="button"
              onClick={() => onSelectVehicle(v.id)}
              className={`rounded-lg px-2.5 py-1 text-xs font-medium ${
                vehicleId === v.id ? 'bg-amber-500 text-zinc-950' : 'bg-white/5 text-zinc-300 hover:bg-white/10'
              }`}
            >
              {v.label}
            </button>
          ))}
          <span className="mx-1 h-4 w-px bg-white/15" />
          {(['day', 'sunset', 'night'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => onSelectTime(t)}
              className={`rounded-lg px-2.5 py-1 text-xs font-medium capitalize ${
                timeOfDay === t ? 'bg-sky-400 text-zinc-950' : 'bg-white/5 text-zinc-300 hover:bg-white/10'
              }`}
            >
              {t}
            </button>
          ))}
        </div>

        <div className="rounded-xl border border-white/10 bg-zinc-950/80 px-3.5 py-2 text-right backdrop-blur">
          <div className="text-xs font-semibold tracking-wide text-amber-400">{streetName}</div>
          <div className="mt-0.5 flex items-center justify-end gap-3 text-[11px] text-zinc-400">
            <span>LIMIT {speedLimit}</span>
            <span>ALT {elevationM.toFixed(1)}m</span>
            <span>CAM [C]: {cameraMode}</span>
            <span>MAP [M]: {showMinimap ? 'ON' : 'OFF'}</span>
          </div>
        </div>
      </div>

      <div className="flex items-end justify-between">
        <div className="rounded-xl border border-white/10 bg-zinc-950/80 px-3 py-2 text-[11px] text-zinc-400 backdrop-blur">
          WASD: Move · F: Foot/TTC · E: Talk/Shop · J/K: Combo · R: Rev · 7: Clear Impound
        </div>

        <div className="flex items-center gap-3 rounded-2xl border border-white/10 bg-zinc-950/85 px-4 py-2.5 backdrop-blur">
          <svg width="76" height="46" viewBox="0 0 80 50" className="overflow-visible">
            <path d="M 8 44 A 32 32 0 0 1 72 44" fill="none" stroke="rgba(255,255,255,0.15)" strokeWidth="7" strokeLinecap="round" />
            <path
              d="M 8 44 A 32 32 0 0 1 72 44"
              fill="none"
              stroke="#f59e0b"
              strokeWidth="7"
              strokeLinecap="round"
              strokeDasharray="188.5"
              strokeDashoffset={dashOffset}
            />
          </svg>
          <div>
            <div className="text-2xl font-bold tabular-nums leading-none">{Math.round(speedKmh)}</div>
            <div className="mt-1 flex items-center gap-2 text-[10px] uppercase tracking-wider text-zinc-400">
              <span>KM/H</span>
              <span className="rounded bg-white/10 px-1.5 py-0.5 text-zinc-100">{gear}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
