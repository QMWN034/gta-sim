'use client';

import { useState, type RefObject } from 'react';
import { Clock, HelpCircle, MapPin, Package, SlidersHorizontal, Smartphone, X } from 'lucide-react';
import { type VehicleId } from '@/sim/vehicles';
import { TORONTO_STOREFRONTS, type ActiveGig, type TorontoStorefront } from '@/sim/storefronts';
import { GTA_HUB_DESTINATIONS, type GtaHubDestination } from '@/sim/gtaHighways';
import type { SignalColor } from '@/sim/trafficSignals';

export type { VehicleId };
export type TimeOfDay = 'day' | 'sunset' | 'night';

export const PAINT_SWATCHES: Array<{ id: string; label: string; hex: string }> = [
  { id: 'cobalt', label: 'BMW Blue', hex: '#1d4ed8' },
  { id: 'ttc', label: 'Rallye Red', hex: '#dc2626' },
  { id: 'arctic', label: 'Pearl White', hex: '#e2e8f0' },
  { id: 'obsidian', label: 'Jet Black', hex: '#111827' },
  { id: 'pine', label: 'Volvo Pine', hex: '#0f766e' },
  { id: 'amber', label: 'Taxi Amber', hex: '#f59e0b' },
];

export interface ApproachingSignalInfo {
  through: SignalColor;
  left: SignalColor;
  isStopSign: boolean;
  distM: number;
}

interface Props {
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
  nearbyPersonalCarLabel: string | null;
  onBoardPersonalCar: () => void;
  activeGig: ActiveGig | null;
  gigDistM: number | null;
  onShift: boolean;
  onSetWaypoint: (x: number, z: number, label: string) => void;
  toast: { title: string; detail?: string; tone: 'neutral' | 'warn' | 'good' } | null;
  onTogglePhone: () => void;
  phoneOpen: boolean;
  trafficDensity: number;
  onChangeTrafficDensity: (level: number) => void;
  insideStore: boolean;
  onTeleportHub?: (hub: GtaHubDestination) => void;
  minimapMode?: 'city' | 'gta';
  onToggleMinimapMode?: () => void;
}

const TIME_OPTIONS: Array<{ id: TimeOfDay; label: string; desc: string }> = [
  { id: 'day', label: 'Day', desc: 'Bright Toronto afternoon' },
  { id: 'sunset', label: 'Sunset', desc: 'Golden hour over the lake' },
  { id: 'night', label: 'Night', desc: 'Lit skyline & towers' },
];

const SHORTCUTS: Array<{ key: string; action: string }> = [
  { key: 'W A S D', action: 'Drive / Walk / Steer' },
  { key: 'F', action: 'Exit, hop in gold-halo car, or board TTC' },
  { key: 'P', action: 'Open Phone (Delivery Job & 4 Cars)' },
  { key: 'E', action: 'Enter storefront or talk to local' },
  { key: 'J / K / Space', action: 'Street combo' },
  { key: 'H / R', action: 'Horn / Rev engine' },
  { key: 'C / M', action: 'Camera / Minimap' },
  { key: '7', action: 'Accident & police rules menu' },
  { key: 'Esc', action: 'Close open panels' },
];

export function SimControlsHud({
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
  nearbyPersonalCarLabel,
  onBoardPersonalCar,
  activeGig,
  gigDistM,
  onShift,
  onSetWaypoint,
  toast,
  onTogglePhone,
  phoneOpen,
  trafficDensity,
  onChangeTrafficDensity,
  insideStore,
  onTeleportHub,
  minimapMode = 'city',
  onToggleMinimapMode,
}: Props) {
  const [openMenu, setOpenMenu] = useState<'none' | 'places' | 'time' | 'traffic' | 'shortcuts'>('none');

  const toggle = (menu: 'places' | 'time' | 'traffic' | 'shortcuts') => {
    setOpenMenu((prev) => (prev === menu ? 'none' : menu));
  };

  const clampedKmh = Math.min(225, Math.max(0, speedKmh));
  const arcLen = 176;
  const dashOffset = arcLen * (1 - clampedKmh / 225);
  const speeding = mode === 'driving' && speedKmh > speedLimit + 18;

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-4 text-zinc-100 select-none">
      {/* Top Bar: Location & Speed Limit (Left) · Clean Action Buttons (Right) */}
      <div className="flex items-start justify-between gap-4">
        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-2.5">
            {mode === 'driving' && (
              <div className="flex h-12 w-10 flex-col items-center justify-center rounded-md border-2 border-zinc-900 bg-white text-zinc-950 shadow-md">
                <span className="font-display text-[8px] font-bold leading-none">MAX</span>
                <span className="font-display text-xl font-bold leading-none tabular-nums">{speedLimit}</span>
              </div>
            )}
            <div className="rounded-lg border border-white/10 bg-[#0d131d]/90 px-3.5 py-2 shadow-md">
              <div className="font-display text-lg font-bold leading-tight text-white">
                {streetName}
              </div>
              <div className="flex items-center gap-2 text-[11px] text-zinc-400">
                <span>{mode === 'ttc' ? 'TTC Transit' : mode === 'foot' ? 'On Foot' : 'Canada LHD'}</span>
                <span aria-hidden="true">·</span>
                <span>{cameraMode}</span>
                {streak >= 2 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-medium text-emerald-400 tabular-nums">{streak} green streak</span>
                  </>
                )}
              </div>
            </div>
          </div>

          {activeGig && onShift && (
            <div className="flex items-center gap-2.5 rounded-lg border border-amber-400/40 bg-[#0d131d]/92 px-3 py-2 text-xs shadow-md">
              <Package className="h-4 w-4 shrink-0 text-amber-400" />
              <div>
                <div className="font-display text-xs font-bold text-amber-400">{activeGig.label}</div>
                <div className="text-[11px] text-zinc-200 tabular-nums">
                  {activeGig.targetName}
                  {gigDistM !== null ? ` · ${gigDistM}m` : ''} · +${activeGig.payout}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Center Notification Toast */}
        {toast && (
          <div
            className={`rounded-lg px-4 py-2 text-center shadow-lg transition-opacity ${
              toast.tone === 'warn'
                ? 'bg-red-600 text-white'
                : toast.tone === 'good'
                  ? 'bg-emerald-700 text-white'
                  : 'bg-[#0d131d]/92 border border-white/10 text-zinc-100'
            }`}
          >
            <div className="font-display text-sm font-bold tracking-wide">{toast.title}</div>
            {toast.detail && <div className="text-[11px] text-white/90">{toast.detail}</div>}
          </div>
        )}

        {/* Right Actions: Phone (replaces old Garage!), Places, Time, Help */}
        <div className="pointer-events-auto relative flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              setOpenMenu('none');
              onTogglePhone();
            }}
            className={`flex h-10 items-center gap-2 rounded-lg px-3.5 font-display text-sm font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              phoneOpen
                ? 'bg-amber-400 text-zinc-950'
                : 'border border-white/10 bg-[#0d131d]/90 text-white hover:bg-[#192334]'
            }`}
          >
            <Smartphone className="h-4 w-4" strokeWidth={2.2} />
            Phone
          </button>

          <button
            type="button"
            onClick={() => toggle('places')}
            className={`flex h-10 items-center gap-2 rounded-lg px-3.5 font-display text-sm font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              openMenu === 'places'
                ? 'bg-white text-zinc-950'
                : 'border border-white/10 bg-[#0d131d]/90 text-white hover:bg-[#192334]'
            }`}
          >
            <MapPin className="h-4 w-4" strokeWidth={2.2} />
            Places
          </button>

          <button
            type="button"
            onClick={() => toggle('traffic')}
            className={`flex h-10 items-center gap-2 rounded-lg px-3.5 font-display text-sm font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              openMenu === 'traffic'
                ? 'bg-white text-zinc-950'
                : 'border border-white/10 bg-[#0d131d]/90 text-white hover:bg-[#192334]'
            }`}
          >
            <SlidersHorizontal className="h-4 w-4" strokeWidth={2.2} />
            Traffic
          </button>

          <button
            type="button"
            onClick={() => toggle('time')}
            className={`flex h-10 items-center gap-2 rounded-lg px-3.5 font-display text-sm font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              openMenu === 'time'
                ? 'bg-white text-zinc-950'
                : 'border border-white/10 bg-[#0d131d]/90 text-white hover:bg-[#192334]'
            }`}
          >
            <Clock className="h-4 w-4" strokeWidth={2.2} />
            Time
          </button>

          <button
            type="button"
            onClick={() => toggle('shortcuts')}
            className={`flex h-10 items-center gap-2 rounded-lg px-3.5 font-display text-sm font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              openMenu === 'shortcuts'
                ? 'bg-white text-zinc-950'
                : 'border border-white/10 bg-[#0d131d]/90 text-white hover:bg-[#192334]'
            }`}
          >
            <HelpCircle className="h-4 w-4" strokeWidth={2.2} />
            Keys
          </button>

          {openMenu === 'places' && (
            <div className="absolute top-12 right-0 w-76 rounded-xl border border-white/10 bg-[#0d131d]/96 p-4 shadow-2xl">
              <div className="mb-2.5 flex items-center justify-between border-b border-white/10 pb-2">
                <span className="font-display text-base font-bold text-white">Toronto Places</span>
                <button
                  type="button"
                  onClick={() => setOpenMenu('none')}
                  aria-label="Close places"
                  className="p-1 text-zinc-400 hover:text-white cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="mb-2 flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-emerald-400">
                <span>GTA Highways &amp; Hubs (1:1)</span>
                <span>Drive or Jump</span>
              </div>
              <div className="mb-3 flex max-h-52 flex-col gap-1 overflow-y-auto pr-1">
                {GTA_HUB_DESTINATIONS.map((hub) => (
                  <button
                    key={hub.id}
                    type="button"
                    onClick={() => {
                      onTeleportHub?.(hub);
                      setOpenMenu('none');
                    }}
                    className="flex items-center justify-between rounded-lg border border-emerald-500/20 bg-[#11241f] px-3 py-2 text-left text-xs transition-colors hover:border-emerald-400/60 hover:bg-[#17352c] cursor-pointer"
                  >
                    <div>
                      <div className="font-semibold text-zinc-100">{hub.label}</div>
                      <div className="text-[10px] text-zinc-400">{hub.subtitle}</div>
                    </div>
                    <span className="font-mono text-[10px] font-bold text-emerald-400 whitespace-nowrap shrink-0">
                      {hub.distanceLabel}
                    </span>
                  </button>
                ))}
              </div>
              <div className="mb-1.5 border-t border-white/10 pt-2 text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                Downtown Storefronts (GPS)
              </div>
              <div className="flex max-h-40 flex-col gap-1 overflow-y-auto pr-1">
                {TORONTO_STOREFRONTS.map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => {
                      onSetWaypoint(st.x, st.z, st.name);
                      setOpenMenu('none');
                    }}
                    className="flex items-center justify-between rounded-lg bg-[#161f2e] px-3 py-2 text-left text-xs hover:bg-zinc-700 cursor-pointer"
                  >
                    <div>
                      <div className="font-semibold text-zinc-100">{st.name}</div>
                      <div className="text-[10px] text-zinc-400">{st.street}</div>
                    </div>
                    <span className="font-mono text-[10px] font-bold text-amber-400">GPS</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {openMenu === 'traffic' && (
            <div className="absolute top-12 right-0 w-64 rounded-xl border border-white/10 bg-[#0d131d]/96 p-4 shadow-2xl">
              <div className="mb-2.5 flex items-center justify-between border-b border-white/10 pb-2">
                <span className="font-display text-base font-bold text-white">Traffic Density</span>
                <button
                  type="button"
                  onClick={() => setOpenMenu('none')}
                  aria-label="Close traffic"
                  className="p-1 text-zinc-400 hover:text-white cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="flex items-center justify-between text-xs text-zinc-300">
                <span>City Load</span>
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
                className="mt-2 w-full accent-amber-400 cursor-pointer"
              />
              <div className="mt-3 grid grid-cols-3 gap-1.5">
                {[
                  { label: 'Light', val: 0.22 },
                  { label: 'Normal', val: 0.6 },
                  { label: 'Packed', val: 1.0 },
                ].map((opt) => {
                  const active = Math.abs(trafficDensity - opt.val) < 0.14;
                  return (
                    <button
                      key={opt.label}
                      type="button"
                      onClick={() => onChangeTrafficDensity(opt.val)}
                      className={`rounded-lg py-1.5 font-display text-xs font-bold transition-colors cursor-pointer ${
                        active ? 'bg-amber-400 text-zinc-950' : 'bg-[#161f2e] text-zinc-200 hover:bg-zinc-700'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {openMenu === 'time' && (
            <div className="absolute top-12 right-0 w-56 rounded-xl border border-white/10 bg-[#0d131d]/96 p-3 shadow-2xl">
              <div className="mb-2 flex items-center justify-between border-b border-white/10 pb-2">
                <span className="font-display text-base font-bold text-white">Time of Day</span>
                <button
                  type="button"
                  onClick={() => setOpenMenu('none')}
                  aria-label="Close time"
                  className="p-1 text-zinc-400 hover:text-white cursor-pointer"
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
                      className={`rounded-lg px-3 py-2 text-left transition-colors cursor-pointer ${
                        active ? 'bg-amber-400 text-zinc-950' : 'text-zinc-200 hover:bg-[#161f2e]'
                      }`}
                    >
                      <div className="font-display text-sm font-bold">{opt.label}</div>
                      <div className={`text-[11px] ${active ? 'text-zinc-900' : 'text-zinc-400'}`}>
                        {opt.desc}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {openMenu === 'shortcuts' && (
            <div className="absolute top-12 right-0 w-80 rounded-xl border border-white/10 bg-[#0d131d]/96 p-4 shadow-2xl">
              <div className="mb-2.5 flex items-center justify-between border-b border-white/10 pb-2">
                <span className="font-display text-base font-bold text-white">Controls</span>
                <button
                  type="button"
                  onClick={() => setOpenMenu('none')}
                  aria-label="Close controls"
                  className="p-1 text-zinc-400 hover:text-white cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="divide-y divide-white/10">
                {SHORTCUTS.map((sc) => (
                  <div key={sc.key} className="flex items-center justify-between gap-3 py-1.5 text-xs">
                    <span className="text-zinc-300">{sc.action}</span>
                    <kbd className="rounded bg-[#1b2434] px-2 py-0.5 font-mono text-[11px] text-amber-300 whitespace-nowrap shrink-0">
                      {sc.key}
                    </kbd>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Contextual Interaction Prompts */}
      <div className="pointer-events-auto self-center mb-auto mt-14 flex flex-col gap-2">
        {!insideStore && nearbyPersonalCarLabel && mode === 'foot' && (
          <button
            type="button"
            onClick={onBoardPersonalCar}
            className="flex items-center gap-2.5 rounded-lg border border-amber-400 bg-[#0d131d]/95 px-4 py-2 text-sm shadow-xl hover:bg-[#192334] cursor-pointer"
          >
            <kbd className="rounded bg-amber-400 px-1.5 py-0.5 font-mono text-xs font-bold text-zinc-950">F</kbd>
            <span className="font-display text-sm font-bold text-white">Drive {nearbyPersonalCarLabel}</span>
          </button>
        )}
        {!insideStore && nearbyStore && (
          <button
            type="button"
            onClick={() => onEnterStore(nearbyStore)}
            className="flex items-center gap-2.5 rounded-lg border border-white/25 bg-[#0d131d]/95 px-4 py-2 text-sm shadow-xl hover:bg-[#192334] cursor-pointer"
          >
            <kbd className="rounded bg-amber-400 px-1.5 py-0.5 font-mono text-xs font-bold text-zinc-950">E</kbd>
            <span className="font-display text-sm font-bold text-white">Enter {nearbyStore.name}</span>
          </button>
        )}
      </div>

      {/* Bottom Row: Minimap + Wallet (Left) · Signal & Speedometer (Right) */}
      <div className="flex items-end justify-between gap-4">
        <div className="flex flex-col gap-1.5">
          {showMinimap && (
            <button
              type="button"
              onClick={onToggleMinimapMode}
              title="Toggle City / GTA Regional Map"
              className="pointer-events-auto relative w-[210px] self-start overflow-hidden rounded-lg border border-white/15 bg-[#0a0f17]/95 shadow-lg cursor-pointer"
            >
              <canvas ref={minimapRef} width={210} height={144} className="block h-[144px] w-[210px]" />
              <span className="absolute top-1.5 right-1.5 rounded bg-black/70 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider text-amber-300">
                {minimapMode === 'gta' ? 'GTA 1:1' : 'CITY'}
              </span>
            </button>
          )}

          <div className="flex items-center gap-2.5 rounded-lg border border-white/10 bg-[#0d131d]/90 px-3 py-1.5 text-[11px] shadow-md">
            <span className="font-mono font-bold text-emerald-400 tabular-nums">${cash}</span>
            <span className="h-3 w-px bg-white/15" aria-hidden="true" />
            <span className="font-mono tabular-nums text-zinc-200">HP {life}</span>
            <span className="h-3 w-px bg-white/15" aria-hidden="true" />
            <span className="font-mono tabular-nums text-amber-300">Rep {respect}</span>
            <span className="h-3 w-px bg-white/15" aria-hidden="true" />
            <span
              className={`font-mono font-semibold tabular-nums ${
                demerits >= 10 || impoundSec > 0 ? 'text-red-400' : 'text-zinc-300'
              }`}
            >
              {impoundSec > 0 ? `Imp ${impoundSec}s` : `Pts ${demerits}/15`}
            </span>
          </div>
        </div>

        <div className="flex items-end gap-2.5">
          {approachingSignal && mode !== 'foot' && (
            <div className="flex flex-col items-center gap-1 rounded-lg border border-white/15 bg-[#0d131d]/92 px-2 py-2 shadow-lg">
              {approachingSignal.isStopSign ? (
                <div className="flex h-8 w-8 items-center justify-center rounded bg-red-600 font-display text-[10px] font-bold text-white">
                  STOP
                </div>
              ) : (
                <>
                  <div
                    className="h-3.5 w-3.5 rounded-full"
                    style={{ backgroundColor: approachingSignal.through === 'red' ? '#ff2d2d' : '#281515' }}
                  />
                  <div
                    className="h-3.5 w-3.5 rounded-full"
                    style={{ backgroundColor: approachingSignal.through === 'yellow' ? '#fbbf24' : '#2a2414' }}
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

          <div className="flex items-center gap-3 rounded-lg border border-white/10 bg-[#0d131d]/92 px-4 py-2.5 shadow-lg">
            <svg width="74" height="44" viewBox="0 0 80 50" className="overflow-visible">
              <path
                d="M 10 44 A 30 30 0 0 1 70 44"
                fill="none"
                stroke="rgba(255,255,255,0.14)"
                strokeWidth="5"
                strokeLinecap="round"
              />
              <path
                d="M 10 44 A 30 30 0 0 1 70 44"
                fill="none"
                stroke={speeding ? '#ef4444' : '#f59e0b'}
                strokeWidth="5"
                strokeLinecap="round"
                strokeDasharray={arcLen}
                strokeDashoffset={dashOffset}
              />
            </svg>
            <div className="min-w-[54px] text-right">
              <div
                className={`font-display text-4xl font-bold leading-none tabular-nums ${
                  speeding ? 'text-red-400' : 'text-white'
                }`}
              >
                {Math.round(speedKmh)}
              </div>
              <div className="mt-1 flex items-center justify-end gap-1.5 text-[10px] text-zinc-400">
                <span>km/h</span>
                <span className="rounded bg-[#1b2434] px-1.5 py-0.5 font-mono font-bold text-amber-300">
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
