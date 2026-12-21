'use client';

import { PLAYER_VEHICLES, TIME_PRESETS, TimeOfDay, VehicleId } from '@/sim/vehicles';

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
}: {
  vehicleId: VehicleId;
  onSelectVehicle: (id: VehicleId) => void;
  timeOfDay: TimeOfDay;
  onSelectTime: (t: TimeOfDay) => void;
  speedKmh: number;
  speedLimit: number;
  streetName: string;
  elevationM: number;
  gear: string;
}) {
  return (
    <>
      <div className="pointer-events-none fixed top-4 left-4 z-20 flex items-center gap-2 rounded-full border border-white/15 bg-zinc-950/85 px-4 py-1.5 text-xs text-zinc-100 backdrop-blur">
        <span className="font-semibold">{streetName}</span>
        <span className="rounded bg-white/15 px-1.5 py-0.5 font-mono text-[11px]">{speedLimit}</span>
      </div>

      <div className="fixed top-4 right-4 z-20 flex flex-col items-end gap-2">
        <div className="flex gap-1 rounded-full border border-white/15 bg-zinc-950/85 p-1 text-xs backdrop-blur">
          {(Object.keys(TIME_PRESETS) as TimeOfDay[]).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => onSelectTime(t)}
              className={`rounded-full px-3 py-1 capitalize transition ${
                timeOfDay === t ? 'bg-amber-400 font-semibold text-zinc-950' : 'text-zinc-300 hover:bg-white/10'
              }`}
            >
              {t}
            </button>
          ))}
        </div>

        <div className="flex gap-1 rounded-full border border-white/15 bg-zinc-950/85 p-1 text-xs backdrop-blur">
          {(Object.keys(PLAYER_VEHICLES) as VehicleId[]).map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => onSelectVehicle(v)}
              className={`rounded-full px-3 py-1 transition ${
                vehicleId === v ? 'bg-sky-400 font-semibold text-zinc-950' : 'text-zinc-300 hover:bg-white/10'
              }`}
            >
              {PLAYER_VEHICLES[v].label}
            </button>
          ))}
        </div>
      </div>

      <div className="pointer-events-none fixed right-4 bottom-4 z-20 w-44 rounded-2xl border border-white/15 bg-zinc-950/85 p-3 text-zinc-100 backdrop-blur">
        <div className="flex items-baseline justify-between">
          <span className="font-mono text-3xl font-bold tabular-nums">{Math.round(speedKmh)}</span>
          <span className="rounded bg-white/10 px-2 py-0.5 font-mono text-xs">{gear}</span>
        </div>
        <div className="mt-1 flex justify-between font-mono text-[10px] text-zinc-400">
          <span>KM/H</span>
          <span>{elevationM.toFixed(1)}M</span>
        </div>
      </div>
    </>
  );
}
