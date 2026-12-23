'use client';

import { useState, type RefObject } from 'react';
import { Car, Clock, HelpCircle, MapPin, Volume2, X } from 'lucide-react';
import { PLAYER_VEHICLES, VEHICLE_ORDER, type VehicleId } from '@/sim/vehicles';
import { TORONTO_STOREFRONTS, type ActiveGig, type TorontoStorefront } from '@/sim/storefronts';
import type { SignalColor } from '@/sim/trafficSignals';

export type { VehicleId };
export type TimeOfDay = 'day' | 'sunset' | 'night';

export const PAINT_SWATCHES: Array<{ id: string; label: string; hex: string }> = [
  { id: 'cobalt', label: 'Harbour Blue', hex: '#2563eb' },
  { id: 'ttc', label: 'TTC Red', hex: '#c81e1e' },
  { id: 'arctic', label: 'Arctic White', hex: '#e5e7eb' },
  { id: 'obsidian', label: 'Obsidian', hex: '#181c24' },
  { id: 'gardiner', label: 'Ontario Green', hex: '#006b54' },
  { id: 'amber', label: 'Taxi Amber', hex: '#d97706' },
];

export interface ApproachingSignalInfo {
  through: SignalColor;
  left: SignalColor;
  isStopSign: boolean;
  distM: number;
}

interface Props {
  vehicleId: VehicleId;
  onSelectVehicle: (v: VehicleId) => void;
  paintColor: string;
  onSelectPaint: (hex: string) => void;
  onRevTest: () => void;
  onHornTest: () => void;
  timeOfDay: TimeOfDay;
  onSelectTime: (t: TimeOfDay) => void;
  speedKmh: number;
  speedLimit: number;
  streetName: string;
  gear: string;
  cameraMode: string;
  showMinimap: boolean;
  minimapRef: RefObject<HTMLCanvasElement | null>;
  life: number;
  respect: number;
  cash: number;
  demerits: number;
  impoundSec: number;
  streak: number;
  mode: 'driving' | 'foot' | 'ttc';
  approachingSignal: ApproachingSignalInfo | null;
  nearbyStore: TorontoStorefront | null;
  onEnterStore: (s: TorontoStorefront) => void;
  activeGig: ActiveGig | null;
  gigDistM: number | null;
  onSetWaypoint: (x: number, z: number, label: string) => void;
  toast: { title: string; detail?: string; tone: 'neutral' | 'warn' | 'good' } | null;
  onToggleVoices: () => void;
}

const TIME_OPTIONS: Array<{ id: TimeOfDay; label: string; desc: string }> = [
  { id: 'day', label: 'Day', desc: 'Clear downtown sky' },
  { id: 'sunset', label: 'Sunset', desc: 'Golden hour over Lake Ontario' },
  { id: 'night', label: 'Night', desc: 'City lights & starry skyline' },
];

const SHORTCUTS: Array<{ key: string; action: string }> = [
  { key: 'W A S D', action: 'Drive / Walk / Steer' },
  { key: 'F', action: 'Step out, enter car, or board TTC' },
  { key: 'E', action: 'Enter nearby store or talk to local' },
  { key: 'J / K / Space', action: 'Street combo (Jab / Hook / Kick)' },
  { key: 'H', action: 'Car horn (crowd reacts)' },
  { key: 'R', action: 'Rev engine' },
  { key: 'C', action: 'Switch camera (Chase / Hood / Orbit)' },
  { key: 'M', action: 'Toggle radar minimap' },
  { key: 'V', action: 'Open Toronto voice pack' },
  { key: '7', action: 'Clear demerits & impound' },
  { key: '1 / 2 / 3', action: 'Pick dialogue response' },
  { key: 'Esc', action: 'Close open panels' },
];

export function SimControlsHud({
  vehicleId,
  onSelectVehicle,
  paintColor,
  onSelectPaint,
  onRevTest,
  onHornTest,
  timeOfDay,
  onSelectTime,
  speedKmh,
  speedLimit,
  streetName,
  gear,
  cameraMode,
  showMinimap,
  minimapRef,
  life,
  respect,
  cash,
  demerits,
  impoundSec,
  streak,
  mode,
  approachingSignal,
  nearbyStore,
  onEnterStore,
  activeGig,
  gigDistM,
  onSetWaypoint,
  toast,
  onToggleVoices,
}: Props) {
  const [openMenu, setOpenMenu] = useState<'none' | 'garage' | 'places' | 'time' | 'shortcuts'>('none');

  const toggle = (menu: 'garage' | 'places' | 'time' | 'shortcuts') => {
    setOpenMenu((prev) => (prev === menu ? 'none' : menu));
  };

  const clampedKmh = Math.min(220, Math.max(0, speedKmh));
  const arcLen = 176;
  const dashOffset = arcLen * (1 - clampedKmh / 220);
  const speeding = mode === 'driving' && speedKmh > speedLimit + 18;

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-4 text-zinc-100 select-none">
      {/* ── Top Bar: Street Sign (Left) & GARAGE / PLACES / TIME / SHORTCUTS (Right) ── */}
      <div className="flex items-start justify-between gap-4">
        {/* Authentic minimal location plaque + Ontario speed limit sign */}
        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-3">
            {mode === 'driving' && (
              <div className="flex h-12 w-10 flex-col items-center justify-center rounded-[4px] border-2 border-zinc-900 bg-zinc-50 text-zinc-950 shadow-md">
                <span className="font-display text-[9px] font-bold leading-none tracking-wider">MAX</span>
                <span className="font-display text-xl font-bold leading-none tabular-nums">{speedLimit}</span>
              </div>
            )}
            <div className="bg-[#0e1116]/88 px-3.5 py-2 shadow-md">
              <div className="font-display text-lg font-semibold leading-tight tracking-wide text-zinc-50">
                {streetName}
              </div>
              <div className="flex items-center gap-2 text-[11px] text-zinc-400">
                <span>
                  {mode === 'ttc' ? 'TTC Transit' : mode === 'foot' ? 'On Foot' : 'LHD · Canada'}
                </span>
                <span aria-hidden="true">·</span>
                <span>{cameraMode}</span>
                {streak >= 2 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-medium text-emerald-400 tabular-nums">{streak} Clean Lights</span>
                  </>
                )}
              </div>
            </div>
          </div>

          {activeGig && (
            <div className="flex items-center gap-3 border-l-4 border-[#e5a00d] bg-[#0e1116]/90 px-3 py-1.5 text-xs shadow-md">
              <div>
                <div className="font-display text-sm font-semibold tracking-wide text-[#e5a00d]">
                  {activeGig.label}
                </div>
                <div className="text-[11px] text-zinc-300">
                  Deliver to {activeGig.targetName}
                  {gigDistM !== null ? ` · ${gigDistM}m` : ''}
                  {' · '}+${activeGig.payout}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Center Notification Toast */}
        {toast && (
          <div
            className={`px-4 py-2 text-center shadow-lg transition-opacity ${
              toast.tone === 'warn'
                ? 'bg-[#b91c1c] text-white'
                : toast.tone === 'good'
                  ? 'bg-[#006b54] text-white'
                  : 'bg-[#0e1116]/92 text-zinc-100'
            }`}
          >
            <div className="font-display text-base font-bold tracking-wider">{toast.title}</div>
            {toast.detail && <div className="text-[11px] text-white/85">{toast.detail}</div>}
          </div>
        )}

        {/* Right: Clean matte navigation buttons */}
        <div className="pointer-events-auto relative flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => toggle('garage')}
            className={`flex h-10 items-center gap-2 px-3.5 font-display text-sm font-semibold tracking-wider transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              openMenu === 'garage'
                ? 'bg-zinc-100 text-zinc-950'
                : 'bg-[#0e1116]/90 text-zinc-100 hover:bg-[#1b2029]'
            }`}
          >
            <Car className="h-4 w-4" strokeWidth={2} />
            GARAGE
          </button>

          <button
            type="button"
            onClick={() => toggle('places')}
            className={`flex h-10 items-center gap-2 px-3.5 font-display text-sm font-semibold tracking-wider transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              openMenu === 'places'
                ? 'bg-zinc-100 text-zinc-950'
                : 'bg-[#0e1116]/90 text-zinc-100 hover:bg-[#1b2029]'
            }`}
          >
            <MapPin className="h-4 w-4" strokeWidth={2} />
            PLACES
          </button>

          <button
            type="button"
            onClick={() => toggle('time')}
            className={`flex h-10 items-center gap-2 px-3.5 font-display text-sm font-semibold tracking-wider transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              openMenu === 'time'
                ? 'bg-zinc-100 text-zinc-950'
                : 'bg-[#0e1116]/90 text-zinc-100 hover:bg-[#1b2029]'
            }`}
          >
            <Clock className="h-4 w-4" strokeWidth={2} />
            TIME
          </button>

          <button
            type="button"
            onClick={() => toggle('shortcuts')}
            className={`flex h-10 items-center gap-2 px-3.5 font-display text-sm font-semibold tracking-wider transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              openMenu === 'shortcuts'
                ? 'bg-zinc-100 text-zinc-950'
                : 'bg-[#0e1116]/90 text-zinc-100 hover:bg-[#1b2029]'
            }`}
          >
            <HelpCircle className="h-4 w-4" strokeWidth={2} />
            SHORTCUTS
          </button>

          {/* ── GARAGE Drawer (8 Real Toronto Vehicles) ── */}
          {openMenu === 'garage' && (
            <div className="absolute top-12 right-0 w-84 bg-[#0e1116]/96 p-4 shadow-2xl border border-zinc-800">
              <div className="mb-3 flex items-center justify-between border-b border-zinc-800 pb-2.5">
                <span className="font-display text-lg font-semibold tracking-wide text-zinc-50">
                  Toronto Garage
                </span>
                <button
                  type="button"
                  onClick={() => setOpenMenu('none')}
                  aria-label="Close garage"
                  className="p-1 text-zinc-400 hover:text-zinc-100 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="flex max-h-72 flex-col gap-1.5 overflow-y-auto pr-1">
                {VEHICLE_ORDER.map((id) => {
                  const spec = PLAYER_VEHICLES[id];
                  const active = vehicleId === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => onSelectVehicle(id)}
                      className={`flex flex-col gap-1 border p-2.5 text-left transition-colors cursor-pointer ${
                        active
                          ? 'border-zinc-200 bg-zinc-800/80 text-white'
                          : 'border-zinc-800/80 bg-zinc-900/50 text-zinc-300 hover:border-zinc-700 hover:bg-zinc-800/40'
                      }`}
                    >
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="font-display text-base font-semibold tracking-wide">
                          {spec.label}
                        </span>
                        <span className="font-mono text-[10px] text-zinc-400">{spec.category}</span>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <div className="mb-0.5 flex justify-between text-[10px] text-zinc-500">
                            <span>Top</span>
                            <span className="tabular-nums">{spec.maxSpeedKmh}</span>
                          </div>
                          <div className="h-1 bg-zinc-700">
                            <div
                              className="h-full bg-zinc-100"
                              style={{ width: `${Math.round((spec.maxSpeedKmh / 225) * 100)}%` }}
                            />
                          </div>
                        </div>
                        <div>
                          <div className="mb-0.5 flex justify-between text-[10px] text-zinc-500">
                            <span>Accel</span>
                            <span className="tabular-nums">{spec.accel}</span>
                          </div>
                          <div className="h-1 bg-zinc-700">
                            <div
                              className="h-full bg-[#e5a00d]"
                              style={{ width: `${Math.round((spec.accel / 22) * 100)}%` }}
                            />
                          </div>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="mt-3 border-t border-zinc-800 pt-3">
                <div className="mb-2 text-xs text-zinc-400">Paint Finish</div>
                <div className="flex items-center gap-2">
                  {PAINT_SWATCHES.map((sw) => (
                    <button
                      key={sw.id}
                      type="button"
                      title={sw.label}
                      aria-label={sw.label}
                      onClick={() => onSelectPaint(sw.hex)}
                      className={`h-7 w-7 border-2 transition-transform cursor-pointer ${
                        paintColor.toLowerCase() === sw.hex.toLowerCase()
                          ? 'scale-110 border-white'
                          : 'border-zinc-700 hover:scale-105'
                      }`}
                      style={{ backgroundColor: sw.hex }}
                    />
                  ))}
                </div>
              </div>

              <div className="mt-3 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={onRevTest}
                  className="bg-zinc-800 py-2 font-display text-sm font-semibold tracking-wider text-zinc-100 hover:bg-zinc-700 cursor-pointer"
                >
                  REV [R]
                </button>
                <button
                  type="button"
                  onClick={onHornTest}
                  className="bg-zinc-800 py-2 font-display text-sm font-semibold tracking-wider text-zinc-100 hover:bg-zinc-700 cursor-pointer"
                >
                  HORN [H]
                </button>
              </div>
            </div>
          )}

          {/* ── PLACES Directory (Walmart, IKEA, Restaurants, Union Station, etc.) ── */}
          {openMenu === 'places' && (
            <div className="absolute top-12 right-0 w-80 bg-[#0e1116]/96 p-4 shadow-2xl border border-zinc-800">
              <div className="mb-2.5 flex items-center justify-between border-b border-zinc-800 pb-2">
                <span className="font-display text-lg font-semibold tracking-wide text-zinc-50">
                  Toronto Places
                </span>
                <button
                  type="button"
                  onClick={() => setOpenMenu('none')}
                  aria-label="Close places"
                  className="p-1 text-zinc-400 hover:text-zinc-100 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="flex max-h-80 flex-col gap-1 overflow-y-auto pr-1">
                {TORONTO_STOREFRONTS.map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => {
                      onSetWaypoint(st.x, st.z, st.name);
                      setOpenMenu('none');
                    }}
                    className="flex items-center justify-between border border-zinc-800/80 bg-zinc-900/50 px-3 py-2 text-left text-xs hover:border-zinc-600 hover:bg-zinc-800 cursor-pointer"
                  >
                    <div>
                      <div className="font-display text-sm font-semibold tracking-wide text-zinc-100">
                        {st.name}
                      </div>
                      <div className="text-[10px] text-zinc-400">{st.street}</div>
                    </div>
                    <span className="font-mono text-[10px] uppercase text-[#e5a00d]">GPS</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* ── TIME Popover ── */}
          {openMenu === 'time' && (
            <div className="absolute top-12 right-0 w-60 bg-[#0e1116]/96 p-3 shadow-2xl border border-zinc-800">
              <div className="mb-2 flex items-center justify-between border-b border-zinc-800 pb-2">
                <span className="font-display text-lg font-semibold tracking-wide text-zinc-50">
                  Time of Day
                </span>
                <button
                  type="button"
                  onClick={() => setOpenMenu('none')}
                  aria-label="Close time menu"
                  className="p-1 text-zinc-400 hover:text-zinc-100 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="flex flex-col gap-1">
                {TIME_OPTIONS.map((opt) => {
                  const active = timeOfDay === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        onSelectTime(opt.id);
                        setOpenMenu('none');
                      }}
                      className={`px-3 py-2 text-left transition-colors cursor-pointer ${
                        active ? 'bg-zinc-100 text-zinc-950' : 'text-zinc-200 hover:bg-zinc-800'
                      }`}
                    >
                      <div className="font-display text-base font-semibold tracking-wide">{opt.label}</div>
                      <div className={`text-[11px] ${active ? 'text-zinc-700' : 'text-zinc-400'}`}>
                        {opt.desc}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* ── SHORTCUTS Panel ── */}
          {openMenu === 'shortcuts' && (
            <div className="absolute top-12 right-0 w-80 bg-[#0e1116]/96 p-4 shadow-2xl border border-zinc-800">
              <div className="mb-2.5 flex items-center justify-between border-b border-zinc-800 pb-2">
                <span className="font-display text-lg font-semibold tracking-wide text-zinc-50">
                  Shortcuts
                </span>
                <button
                  type="button"
                  onClick={() => setOpenMenu('none')}
                  aria-label="Close shortcuts"
                  className="p-1 text-zinc-400 hover:text-zinc-100 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="divide-y divide-zinc-800/80">
                {SHORTCUTS.map((sc) => (
                  <div key={sc.key} className="flex items-center justify-between gap-3 py-1.5 text-xs">
                    <span className="text-zinc-300">{sc.action}</span>
                    <kbd className="bg-zinc-800 px-2 py-0.5 font-mono text-[11px] text-zinc-100 whitespace-nowrap shrink-0">
                      {sc.key}
                    </kbd>
                  </div>
                ))}
              </div>
              <button
                type="button"
                onClick={() => {
                  setOpenMenu('none');
                  onToggleVoices();
                }}
                className="mt-3 flex w-full items-center justify-center gap-2 bg-zinc-800 py-2 font-display text-sm font-semibold tracking-wider text-zinc-100 hover:bg-zinc-700 cursor-pointer"
              >
                <Volume2 className="h-4 w-4" />
                VOICE PACK
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Nearby Enterable Store Prompt */}
      {nearbyStore && (
        <div className="pointer-events-auto self-center mb-auto mt-16">
          <button
            type="button"
            onClick={() => onEnterStore(nearbyStore)}
            className="flex items-center gap-2.5 border border-zinc-200 bg-[#0e1116]/94 px-4 py-2 text-sm shadow-xl hover:bg-zinc-800 cursor-pointer"
          >
            <kbd className="bg-[#e5a00d] px-1.5 py-0.5 font-mono text-xs font-bold text-zinc-950">E</kbd>
            <span className="font-display text-base font-semibold tracking-wide text-white">
              ENTER {nearbyStore.name.toUpperCase()}
            </span>
          </button>
        </div>
      )}

      {/* ── Bottom Row: Radar Minimap + Slim Meters (Left) & Speedometer + Signal Ahead (Right) ── */}
      <div className="flex items-end justify-between gap-4">
        <div className="flex flex-col gap-1.5">
          {showMinimap && (
            <div className="w-[210px] self-start overflow-hidden border border-zinc-700/80 bg-[#0b0e13]/92 shadow-lg">
              <canvas ref={minimapRef} width={210} height={144} className="block h-[144px] w-[210px]" />
            </div>
          )}

          {/* Clean compact status strip with CAD Wallet */}
          <div className="flex items-center gap-2.5 bg-[#0e1116]/90 px-3 py-1.5 text-[11px] shadow-md">
            <div className="flex items-center gap-1">
              <span className="text-emerald-400 font-semibold">$</span>
              <span className="font-mono font-semibold text-zinc-100 tabular-nums">{cash}</span>
            </div>
            <span className="h-3 w-px bg-zinc-700" aria-hidden="true" />
            <div className="flex items-center gap-1">
              <span className="text-zinc-400">HP</span>
              <span className="font-mono font-semibold text-zinc-100 tabular-nums">{life}</span>
            </div>
            <span className="h-3 w-px bg-zinc-700" aria-hidden="true" />
            <div className="flex items-center gap-1">
              <span className="text-zinc-400">Rep</span>
              <span className="font-mono font-semibold text-zinc-100 tabular-nums">{respect}</span>
            </div>
            <span className="h-3 w-px bg-zinc-700" aria-hidden="true" />
            <div className="flex items-center gap-1">
              <span className={demerits >= 10 || impoundSec > 0 ? 'text-red-400' : 'text-zinc-400'}>
                {impoundSec > 0 ? 'Imp' : 'Pts'}
              </span>
              <span
                className={`font-mono font-semibold tabular-nums ${
                  demerits >= 10 || impoundSec > 0 ? 'text-red-400' : 'text-zinc-100'
                }`}
              >
                {impoundSec > 0 ? `${impoundSec}s` : `${demerits}/15`}
              </span>
            </div>
          </div>
        </div>

        {/* Bottom-Right: Live Signal Ahead + Clean Automotive Speedometer */}
        <div className="flex items-end gap-2.5">
          {approachingSignal && mode !== 'foot' && (
            <div className="flex flex-col items-center gap-1 border border-zinc-700/80 bg-[#0e1116]/92 px-2 py-2 shadow-lg">
              {approachingSignal.isStopSign ? (
                <div className="flex h-9 w-9 items-center justify-center bg-[#c81e1e] font-display text-[11px] font-bold tracking-wide text-white">
                  STOP
                </div>
              ) : (
                <>
                  <div
                    className="h-3.5 w-3.5 rounded-full"
                    style={{ backgroundColor: approachingSignal.through === 'red' ? '#ff2d2d' : '#2a1616' }}
                  />
                  <div
                    className="h-3.5 w-3.5 rounded-full"
                    style={{ backgroundColor: approachingSignal.through === 'yellow' ? '#fbbf24' : '#2b2514' }}
                  />
                  <div
                    className="h-3.5 w-3.5 rounded-full"
                    style={{ backgroundColor: approachingSignal.through === 'green' ? '#22c55e' : '#12291c' }}
                  />
                  {approachingSignal.left === 'green' && (
                    <div className="font-mono text-[10px] font-bold leading-none text-emerald-400">↰</div>
                  )}
                </>
              )}
              <span className="font-mono text-[9px] text-zinc-400 tabular-nums">
                {approachingSignal.distM}m
              </span>
            </div>
          )}

          <div className="flex items-center gap-3 bg-[#0e1116]/92 px-4 py-2.5 shadow-lg">
            <svg width="74" height="44" viewBox="0 0 80 50" className="overflow-visible">
              <path
                d="M 10 44 A 30 30 0 0 1 70 44"
                fill="none"
                stroke="rgba(255,255,255,0.14)"
                strokeWidth="5"
                strokeLinecap="butt"
              />
              <path
                d="M 10 44 A 30 30 0 0 1 70 44"
                fill="none"
                stroke={speeding ? '#ef4444' : '#e5a00d'}
                strokeWidth="5"
                strokeLinecap="butt"
                strokeDasharray={arcLen}
                strokeDashoffset={dashOffset}
              />
            </svg>
            <div className="min-w-[54px] text-right">
              <div
                className={`font-display text-4xl font-bold leading-none tabular-nums ${
                  speeding ? 'text-red-400' : 'text-zinc-50'
                }`}
              >
                {Math.round(speedKmh)}
              </div>
              <div className="mt-1 flex items-center justify-end gap-1.5 text-[10px] text-zinc-400">
                <span>km/h</span>
                <span className="bg-zinc-800 px-1.5 py-0.5 font-mono font-semibold text-zinc-100">
                  {gear}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
