'use client';

import { useState } from 'react';
import {
  Car,
  MapPin,
  Package,
  Shield,
  Volume2,
  X,
  Navigation,
  CheckCircle2,
  Power,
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
  onToggleVoices: () => void;
  onRevTest: () => void;
  onHornTest: () => void;
}

type PhoneApp = 'home' | 'delivery' | 'cars' | 'gps';

export function CityPhone({
  open,
  onClose,
  cash,
  respect,
  demerits,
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
  onToggleVoices,
  onRevTest,
  onHornTest,
}: Props) {
  const [app, setApp] = useState<PhoneApp>('home');

  if (!open) return null;

  return (
    <div className="pointer-events-auto fixed bottom-24 right-5 z-40 w-[300px] overflow-hidden rounded-[26px] border-2 border-zinc-600/80 bg-[#0d131d] text-zinc-100 shadow-2xl">
      {/* Phone notch & status bar */}
      <div className="flex items-center justify-between bg-[#090d14] px-5 py-2 text-[11px] font-medium text-zinc-300">
        <span className="font-mono tabular-nums">5:42</span>
        <div className="h-3 w-16 rounded-full bg-zinc-800" />
        <button
          type="button"
          onClick={onClose}
          aria-label="Close phone"
          className="text-zinc-400 hover:text-white cursor-pointer"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Header bar inside active app */}
      <div className="flex items-center justify-between border-b border-white/10 px-4 py-2.5">
        <button
          type="button"
          onClick={() => setApp('home')}
          className="font-display text-sm font-bold tracking-wide text-white hover:text-amber-400 cursor-pointer"
        >
          {app === 'home'
            ? 'Toronto OS'
            : app === 'delivery'
              ? '‹ Delivery Job'
              : app === 'cars'
                ? '‹ My 4 Cars'
                : '‹ GPS Places'}
        </button>
        <span className="font-mono text-xs font-semibold text-emerald-400 tabular-nums">
          ${cash}
        </span>
      </div>

      {/* App Content */}
      <div className="max-h-[380px] overflow-y-auto p-3.5">
        {app === 'home' && (
          <div className="space-y-3">
            {/* Compact player summary */}
            <div className="rounded-xl bg-[#161f2e] p-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-zinc-400">Driver Status</span>
                <span className={`font-semibold ${onShift ? 'text-emerald-400' : 'text-zinc-300'}`}>
                  {onShift ? 'On Shift' : 'Off Duty'}
                </span>
              </div>
              <div className="mt-2 grid grid-cols-3 gap-2 border-t border-white/10 pt-2 text-center">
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

            {/* App Grid */}
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setApp('delivery')}
                className="flex flex-col items-center gap-1.5 rounded-xl bg-amber-500/15 p-3.5 text-center border border-amber-400/30 hover:bg-amber-500/25 cursor-pointer"
              >
                <Package className="h-5 w-5 text-amber-400" />
                <span className="font-display text-xs font-bold text-white">Delivery Job</span>
                <span className="text-[10px] text-zinc-300">{onShift ? 'Active' : 'Start shift'}</span>
              </button>

              <button
                type="button"
                onClick={() => setApp('cars')}
                className="flex flex-col items-center gap-1.5 rounded-xl bg-sky-500/15 p-3.5 text-center border border-sky-400/30 hover:bg-sky-500/25 cursor-pointer"
              >
                <Car className="h-5 w-5 text-sky-400" />
                <span className="font-display text-xs font-bold text-white">My 4 Cars</span>
                <span className="text-[10px] text-zinc-300">Gold-halo lots</span>
              </button>

              <button
                type="button"
                onClick={() => setApp('gps')}
                className="flex flex-col items-center gap-1.5 rounded-xl bg-emerald-500/15 p-3.5 text-center border border-emerald-400/30 hover:bg-emerald-500/25 cursor-pointer"
              >
                <MapPin className="h-5 w-5 text-emerald-400" />
                <span className="font-display text-xs font-bold text-white">GPS Places</span>
                <span className="text-[10px] text-zinc-300">Storefronts</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenRules();
                }}
                className="flex flex-col items-center gap-1.5 rounded-xl bg-zinc-700/30 p-3.5 text-center border border-white/10 hover:bg-zinc-700/50 cursor-pointer"
              >
                <Shield className="h-5 w-5 text-zinc-200" />
                <span className="font-display text-xs font-bold text-white">Rules [7]</span>
                <span className="text-[10px] text-zinc-300">Police &amp; hits</span>
              </button>
            </div>

            {/* Quick Vehicle / Audio Row */}
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={onRevTest}
                className="rounded-lg bg-[#161f2e] py-2 text-[11px] font-semibold text-zinc-200 hover:bg-zinc-700 cursor-pointer"
              >
                Rev [R]
              </button>
              <button
                type="button"
                onClick={onHornTest}
                className="rounded-lg bg-[#161f2e] py-2 text-[11px] font-semibold text-zinc-200 hover:bg-zinc-700 cursor-pointer"
              >
                Horn [H]
              </button>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onToggleVoices();
                }}
                className="flex items-center justify-center gap-1 rounded-lg bg-[#161f2e] py-2 text-[11px] font-semibold text-zinc-200 hover:bg-zinc-700 cursor-pointer"
              >
                <Volume2 className="h-3 w-3" /> Voices
              </button>
            </div>
          </div>
        )}

        {app === 'delivery' && (
          <div className="space-y-3 text-xs">
            <button
              type="button"
              onClick={onToggleShift}
              className={`flex w-full items-center justify-center gap-2 rounded-xl py-3 font-display text-sm font-bold transition-colors cursor-pointer ${
                onShift
                  ? 'bg-red-600 text-white hover:bg-red-500'
                  : 'bg-emerald-600 text-white hover:bg-emerald-500'
              }`}
            >
              <Power className="h-4 w-4" />
              {onShift ? 'Clock Out (Turn Off Job)' : 'Start Delivery Driver Shift'}
            </button>

            {onShift && activeGig ? (
              <div className="rounded-xl bg-[#161f2e] p-3.5 border border-amber-400/35">
                <div className="text-[10px] font-semibold text-amber-400">Active Drop-off</div>
                <div className="mt-1 font-display text-base font-bold text-white">
                  {activeGig.label}
                </div>
                <div className="mt-1 text-zinc-300">
                  To: {activeGig.targetName}
                </div>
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
                  className="mt-3 w-full rounded-lg bg-zinc-800 py-2 text-[11px] font-semibold text-zinc-200 hover:bg-zinc-700 cursor-pointer"
                >
                  Swap for Next Order
                </button>
              </div>
            ) : (
              <div className="rounded-xl bg-[#161f2e] p-4 text-center text-zinc-400">
                <CheckCircle2 className="mx-auto mb-1.5 h-6 w-6 text-zinc-500" />
                Toggle shift ON anytime to earn CAD delivering food and packages across downtown Toronto.
              </div>
            )}
          </div>
        )}

        {app === 'cars' && (
          <div className="space-y-2.5 text-xs">
            <p className="text-[11px] text-zinc-400">
              Your 4 cars are parked in downtown lots with gold halos. Walk up and press <strong className="text-white">F</strong> to drive any one.
            </p>
            {PERSONAL_CAR_IDS.map((id) => {
              const spec = PLAYER_VEHICLES[id];
              const info = personalCars.find((c) => c.id === id);
              const color = info?.color ?? spec.accentColor;
              return (
                <div key={id} className="rounded-xl bg-[#161f2e] p-3 border border-white/10">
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
                        className="flex items-center gap-1 rounded-md bg-amber-400 px-2.5 py-1 text-[10px] font-bold text-zinc-950 hover:bg-amber-300 cursor-pointer whitespace-nowrap shrink-0"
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
                className="flex items-center justify-between rounded-lg bg-[#161f2e] px-3 py-2 text-left hover:bg-zinc-700 cursor-pointer"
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

      {/* Bottom home pill */}
      <div className="flex justify-center bg-[#090d14] py-2">
        <button
          type="button"
          onClick={() => setApp('home')}
          aria-label="Phone home"
          className="h-1 w-20 rounded-full bg-zinc-500 hover:bg-zinc-300 cursor-pointer"
        />
      </div>
    </div>
  );
}
