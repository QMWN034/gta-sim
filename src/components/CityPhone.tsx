'use client';

import { useState } from 'react';
import {
  Car,
  CheckCircle2,
  MapPin,
  Navigation,
  Package,
  Power,
  Shield,
  SlidersHorizontal,
  Volume2,
  Wifi,
  X,
} from 'lucide-react';
import { PLAYER_VEHICLES, PERSONAL_CAR_IDS, type VehicleId } from '@/sim/vehicles';
import { TORONTO_STOREFRONTS, type ActiveGig } from '@/sim/storefronts';
import { PAINT_SWATCHES } from '@/components/SimControlsHud';

export interface PersonalCarInfo {
  id: VehicleId;
  lotName: string;
  x: number;
  z: number;
  color: string;
  isCurrent: boolean;
}

interface Props {
  open: boolean;
  onClose: () => void;
  cash: number;
  respect: number;
  demerits: number;
  impoundSec: number;
  trafficDensity: number;
  onChangeTrafficDensity: (level: number) => void;
  onShift: boolean;
  onToggleShift: () => void;
  deliveriesDone: number;
  activeGig: ActiveGig | null;
  gigDistM: number | null;
  onNewDelivery: () => void;
  personalCars: PersonalCarInfo[];
  onRepaintCar: (id: VehicleId, hex: string) => void;
  onSetWaypoint: (x: number, z: number, label: string) => void;
  onOpenRules: () => void;
  onRevTest: () => void;
  onHornTest: () => void;
}

type PhoneApp = 'home' | 'delivery' | 'cars' | 'gps' | 'traffic';

const DENSITY_PRESETS = [
  { label: 'Light', value: 0.22, desc: 'Open roads' },
  { label: 'Normal', value: 0.6, desc: 'Busy city' },
  { label: 'Rush Hour', value: 1.0, desc: 'Packed gridlock' },
];

export function CityPhone({
  open,
  onClose,
  cash,
  respect,
  demerits,
  impoundSec,
  trafficDensity,
  onChangeTrafficDensity,
  onShift,
  onToggleShift,
  deliveriesDone,
  activeGig,
  gigDistM,
  onNewDelivery,
  personalCars,
  onRepaintCar,
  onSetWaypoint,
  onOpenRules,
  onRevTest,
  onHornTest,
}: Props) {
  const [app, setApp] = useState<PhoneApp>('home');

  if (!open) return null;

  const trafficLabel =
    trafficDensity >= 0.85 ? 'Rush Hour' : trafficDensity >= 0.45 ? 'Normal' : 'Light';

  return (
    <div className="pointer-events-auto fixed bottom-24 right-5 z-40 w-[308px] overflow-hidden rounded-[32px] border border-zinc-500/60 bg-[#0b1019]/98 text-zinc-100 shadow-[0_24px_60px_rgba(0,0,0,0.65)] ring-1 ring-white/10">
      {/* Smartphone top status bar */}
      <div className="flex items-center justify-between bg-[#070a10] px-5 py-2.5 text-[11px] font-medium text-zinc-300">
        <span className="font-mono font-semibold tabular-nums">5:42</span>
        <div className="flex h-4 w-20 items-center justify-center rounded-full bg-black ring-1 ring-white/10">
          <div className="h-1.5 w-1.5 rounded-full bg-zinc-700" />
        </div>
        <div className="flex items-center gap-1.5 text-zinc-300">
          <Wifi className="h-3 w-3" />
          <div className="h-2.5 w-5 rounded-[3px] border border-zinc-400 p-[1px]">
            <div className="h-full w-4/5 rounded-[1px] bg-emerald-400" />
          </div>
        </div>
      </div>

      {/* App Navigation Bar */}
      <div className="flex items-center justify-between border-b border-white/10 px-4 py-2.5">
        <button
          type="button"
          onClick={() => setApp('home')}
          className="font-display text-sm font-bold tracking-wide text-white transition-colors hover:text-amber-400 cursor-pointer"
        >
          {app === 'home'
            ? 'Toronto OS'
            : app === 'delivery'
              ? '‹ Delivery Job'
              : app === 'cars'
                ? '‹ My 4 Cars'
                : app === 'traffic'
                  ? '‹ Traffic Flow'
                  : '‹ GPS Places'}
        </button>
        <div className="flex items-center gap-2">
          <span className="font-mono text-xs font-bold text-emerald-400 tabular-nums">${cash}</span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close phone"
            className="rounded-md p-0.5 text-zinc-400 hover:bg-white/10 hover:text-white cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Active 10s Impound Countdown Banner (phone stays usable while waiting!) */}
      {impoundSec > 0 && (
        <div className="flex items-center justify-between border-b border-red-500/30 bg-red-600/20 px-4 py-2 text-[11px]">
          <span className="font-semibold text-red-200">Car Impounded</span>
          <span className="font-mono font-bold text-red-100 tabular-nums">Release in {impoundSec}s</span>
        </div>
      )}

      {/* App Screen Content */}
      <div className="max-h-[390px] overflow-y-auto p-3.5">
        {app === 'home' && (
          <div className="space-y-3">
            {/* Driver Summary Tile */}
            <div className="rounded-2xl bg-[#141c2b] p-3.5 text-xs ring-1 ring-white/5">
              <div className="flex items-center justify-between">
                <span className="text-zinc-400">Driver Profile</span>
                <span className={`font-semibold ${onShift ? 'text-emerald-400' : 'text-zinc-300'}`}>
                  {onShift ? 'On Shift' : 'Free Roam'}
                </span>
              </div>
              <div className="mt-2.5 grid grid-cols-3 gap-2 border-t border-white/10 pt-2.5 text-center">
                <div>
                  <div className="font-mono text-sm font-bold text-white tabular-nums">{deliveriesDone}</div>
                  <div className="text-[10px] text-zinc-400">Drops</div>
                </div>
                <div>
                  <div className="font-mono text-sm font-bold text-amber-400 tabular-nums">{respect}</div>
                  <div className="text-[10px] text-zinc-400">Rep</div>
                </div>
                <div>
                  <div className="font-mono text-sm font-bold text-zinc-100 tabular-nums">{demerits}/15</div>
                  <div className="text-[10px] text-zinc-400">Pts</div>
                </div>
              </div>
            </div>

            {/* Primary App Grid */}
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setApp('delivery')}
                className="flex flex-col items-start gap-1.5 rounded-2xl bg-amber-500/12 p-3.5 text-left ring-1 ring-amber-400/25 transition-colors hover:bg-amber-500/22 cursor-pointer"
              >
                <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-400/20 text-amber-400">
                  <Package className="h-4 w-4" />
                </div>
                <span className="font-display text-xs font-bold text-white">Delivery Job</span>
                <span className="text-[10px] text-zinc-400">{onShift ? 'Order active' : 'Toggle shift'}</span>
              </button>

              <button
                type="button"
                onClick={() => setApp('cars')}
                className="flex flex-col items-start gap-1.5 rounded-2xl bg-sky-500/12 p-3.5 text-left ring-1 ring-sky-400/25 transition-colors hover:bg-sky-500/22 cursor-pointer"
              >
                <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-sky-400/20 text-sky-400">
                  <Car className="h-4 w-4" />
                </div>
                <span className="font-display text-xs font-bold text-white">My 4 Cars</span>
                <span className="text-[10px] text-zinc-400">Paint &amp; GPS</span>
              </button>

              <button
                type="button"
                onClick={() => setApp('gps')}
                className="flex flex-col items-start gap-1.5 rounded-2xl bg-emerald-500/12 p-3.5 text-left ring-1 ring-emerald-400/25 transition-colors hover:bg-emerald-500/22 cursor-pointer"
              >
                <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-400/20 text-emerald-400">
                  <MapPin className="h-4 w-4" />
                </div>
                <span className="font-display text-xs font-bold text-white">GPS Places</span>
                <span className="text-[10px] text-zinc-400">Enterable stores</span>
              </button>

              <button
                type="button"
                onClick={() => setApp('traffic')}
                className="flex flex-col items-start gap-1.5 rounded-2xl bg-violet-500/12 p-3.5 text-left ring-1 ring-violet-400/25 transition-colors hover:bg-violet-500/22 cursor-pointer"
              >
                <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-violet-400/20 text-violet-300">
                  <SlidersHorizontal className="h-4 w-4" />
                </div>
                <span className="font-display text-xs font-bold text-white">Traffic</span>
                <span className="text-[10px] text-zinc-400">{trafficLabel}</span>
              </button>
            </div>

            {/* Bottom Utility Row */}
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={onRevTest}
                className="flex items-center justify-center gap-1 rounded-xl bg-[#141c2b] py-2 text-[11px] font-semibold text-zinc-200 ring-1 ring-white/5 hover:bg-[#1e293d] cursor-pointer"
              >
                <Volume2 className="h-3 w-3 text-amber-400" /> Rev
              </button>
              <button
                type="button"
                onClick={onHornTest}
                className="rounded-xl bg-[#141c2b] py-2 text-[11px] font-semibold text-zinc-200 ring-1 ring-white/5 hover:bg-[#1e293d] cursor-pointer"
              >
                Horn [H]
              </button>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenRules();
                }}
                className="flex items-center justify-center gap-1 rounded-xl bg-[#141c2b] py-2 text-[11px] font-semibold text-zinc-200 ring-1 ring-white/5 hover:bg-[#1e293d] cursor-pointer"
              >
                <Shield className="h-3 w-3 text-zinc-300" /> Rules
              </button>
            </div>
          </div>
        )}

        {app === 'traffic' && (
          <div className="space-y-3 text-xs">
            <div className="rounded-2xl bg-[#141c2b] p-3.5 ring-1 ring-white/5">
              <div className="flex items-center justify-between">
                <span className="text-zinc-400">Live Traffic Density</span>
                <span className="font-mono font-bold text-amber-400 tabular-nums">
                  {Math.round(trafficDensity * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0.12}
                max={1}
                step={0.04}
                value={trafficDensity}
                onChange={(e) => onChangeTrafficDensity(parseFloat(e.target.value))}
                className="mt-3 w-full accent-amber-400 cursor-pointer"
              />
              <div className="mt-3 grid grid-cols-3 gap-1.5">
                {DENSITY_PRESETS.map((p) => {
                  const active = Math.abs(trafficDensity - p.value) < 0.14;
                  return (
                    <button
                      key={p.label}
                      type="button"
                      onClick={() => onChangeTrafficDensity(p.value)}
                      className={`rounded-xl px-2 py-2 text-center transition-colors cursor-pointer ${
                        active
                          ? 'bg-amber-400 font-bold text-zinc-950'
                          : 'bg-[#0b1019] text-zinc-300 hover:bg-[#1e293d]'
                      }`}
                    >
                      <div className="font-display text-[11px] font-bold">{p.label}</div>
                      <div className={`text-[9px] ${active ? 'text-zinc-900' : 'text-zinc-500'}`}>
                        {p.desc}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
            <p className="px-1 text-[11px] leading-relaxed text-zinc-400">
              In Rush Hour, the Gardiner and downtown avenues pack bumper-to-bumper and crawl slowly. Dial down to Light for fast open driving.
            </p>
          </div>
        )}

        {app === 'delivery' && (
          <div className="space-y-3 text-xs">
            <button
              type="button"
              onClick={onToggleShift}
              className={`flex w-full items-center justify-center gap-2 rounded-2xl py-3 font-display text-sm font-bold transition-colors cursor-pointer ${
                onShift
                  ? 'bg-red-600 text-white hover:bg-red-500'
                  : 'bg-emerald-600 text-white hover:bg-emerald-500'
              }`}
            >
              <Power className="h-4 w-4" />
              {onShift ? 'Clock Out (Pause Shift)' : 'Start Delivery Driver Shift'}
            </button>

            {onShift && activeGig ? (
              <div className="rounded-2xl bg-[#141c2b] p-3.5 ring-1 ring-amber-400/35">
                <div className="text-[10px] font-semibold text-amber-400">Active Drop-off</div>
                <div className="mt-1 font-display text-base font-bold text-white">{activeGig.label}</div>
                <div className="mt-1 text-zinc-300">To: {activeGig.targetName}</div>
                <div className="mt-2.5 flex items-center justify-between border-t border-white/10 pt-2">
                  <span className="font-mono font-bold text-emerald-400 tabular-nums">
                    +${activeGig.payout} CAD
                  </span>
                  <span className="font-mono text-zinc-300 tabular-nums">
                    {gigDistM !== null ? `${gigDistM}m away` : 'Follow gold beam'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={onNewDelivery}
                  className="mt-3 w-full rounded-xl bg-zinc-800 py-2 text-[11px] font-semibold text-zinc-200 hover:bg-zinc-700 cursor-pointer"
                >
                  Swap for Next Order
                </button>
              </div>
            ) : (
              <div className="rounded-2xl bg-[#141c2b] p-4 text-center text-zinc-400 ring-1 ring-white/5">
                <CheckCircle2 className="mx-auto mb-1.5 h-6 w-6 text-zinc-500" />
                Toggle shift ON anytime to earn CAD delivering orders across downtown Toronto.
              </div>
            )}
          </div>
        )}

        {app === 'cars' && (
          <div className="space-y-2.5 text-xs">
            <p className="text-[11px] text-zinc-400">
              Your 4 cars sit in road-connected downtown lots with gold halos. Press{' '}
              <strong className="text-white">F</strong> nearby to hop in or switch cars.
            </p>
            {PERSONAL_CAR_IDS.map((id) => {
              const spec = PLAYER_VEHICLES[id];
              const info = personalCars.find((c) => c.id === id);
              const color = info?.color ?? spec.accentColor;
              return (
                <div key={id} className="rounded-2xl bg-[#141c2b] p-3 ring-1 ring-white/5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-display text-sm font-bold text-white">{spec.label}</div>
                      <div className="text-[10px] text-zinc-400">
                        {info?.isCurrent ? 'Driving now' : info?.lotName ?? 'Downtown Lot'}
                      </div>
                    </div>
                    {info && !info.isCurrent && (
                      <button
                        type="button"
                        onClick={() => {
                          onSetWaypoint(info.x, info.z, spec.label);
                          onClose();
                        }}
                        className="flex items-center gap-1 rounded-lg bg-amber-400 px-2.5 py-1 text-[10px] font-bold text-zinc-950 hover:bg-amber-300 cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <Navigation className="h-3 w-3" /> GPS
                      </button>
                    )}
                  </div>
                  <div className="mt-2.5 flex items-center gap-1.5">
                    {PAINT_SWATCHES.map((sw) => (
                      <button
                        key={sw.id}
                        type="button"
                        aria-label={`${spec.label} ${sw.label}`}
                        title={sw.label}
                        onClick={() => onRepaintCar(id, sw.hex)}
                        className={`h-5 w-5 rounded-full border-2 cursor-pointer ${
                          color.toLowerCase() === sw.hex.toLowerCase()
                            ? 'scale-110 border-white'
                            : 'border-zinc-700'
                        }`}
                        style={{ backgroundColor: sw.hex }}
                      />
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {app === 'gps' && (
          <div className="flex flex-col gap-1.5 text-xs">
            {TORONTO_STOREFRONTS.map((st) => (
              <button
                key={st.id}
                type="button"
                onClick={() => {
                  onSetWaypoint(st.x, st.z, st.name);
                  onClose();
                }}
                className="flex items-center justify-between rounded-xl bg-[#141c2b] px-3 py-2 text-left ring-1 ring-white/5 hover:bg-[#1e293d] cursor-pointer"
              >
                <div>
                  <div className="font-semibold text-zinc-100">{st.name}</div>
                  <div className="text-[10px] text-zinc-400">{st.street}</div>
                </div>
                <span className="font-mono text-[10px] font-bold text-amber-400">GPS</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Bottom gesture home indicator */}
      <div className="flex justify-center bg-[#070a10] py-2">
        <button
          type="button"
          onClick={() => setApp('home')}
          aria-label="Phone home"
          className="h-1 w-24 rounded-full bg-zinc-600 transition-colors hover:bg-zinc-300 cursor-pointer"
        />
      </div>
    </div>
  );
}
