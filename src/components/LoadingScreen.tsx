'use client';

import { useEffect, useState } from 'react';

const SLIDES = [
  {
    src: '/images/loading/skyline.jpg',
    caption: 'Downtown Toronto Waterfront · Lake Ontario & CN Tower',
  },
  {
    src: '/images/loading/gardiner.jpg',
    caption: 'Gardiner Expressway Eastbound · Sunset Approach',
  },
  {
    src: '/images/loading/streetcar.jpg',
    caption: 'King Street West · TTC 504 Streetcar & Ground-Floor Storefronts',
  },
];

interface Props {
  ready: boolean;
  onSkip: () => void;
}

export function LoadingScreen({ ready, onSkip }: Props) {
  const [slideIdx, setSlideIdx] = useState(0);

  useEffect(() => {
    const id = window.setInterval(() => {
      setSlideIdx((prev) => (prev + 1) % SLIDES.length);
    }, 3600);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === '7') {
        e.preventDefault();
        onSkip();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onSkip]);

  const active = SLIDES[slideIdx];

  return (
    <div className="fixed inset-0 z-50 flex flex-col justify-between overflow-hidden bg-[#090c12] font-serif text-zinc-100">
      {/* Full-bleed real-photo Toronto background slideshow */}
      {SLIDES.map((s, idx) => (
        <img
          key={s.src}
          src={s.src}
          alt={s.caption}
          className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-1000 ${
            idx === slideIdx ? 'opacity-100' : 'opacity-0'
          }`}
        />
      ))}
      <div className="absolute inset-0 bg-gradient-to-t from-[#090c12] via-[#090c12]/65 to-[#090c12]/50" />

      {/* Top Bar */}
      <div className="relative z-10 flex items-center justify-between px-8 py-6">
        <div>
          <h1 className="text-4xl font-bold tracking-tight text-white drop-shadow-md">
            Toronto Drive
          </h1>
          <p className="mt-1 text-sm italic text-zinc-300">{active.caption}</p>
        </div>

        <button
          type="button"
          onClick={onSkip}
          className="flex items-center gap-2.5 border border-amber-400/80 bg-[#0e1116]/90 px-5 py-2.5 text-sm font-semibold text-amber-300 shadow-lg hover:bg-amber-400 hover:text-zinc-950 cursor-pointer"
        >
          <span>{ready ? 'Enter City' : 'Skip Loading'}</span>
          <kbd className="border border-current px-1.5 py-0.5 font-mono text-xs">7</kbd>
        </button>
      </div>

      {/* Bottom: Clear Game Instructions + NPC Bot vs Interactive NPC Legend */}
      <div className="relative z-10 mx-auto mb-8 grid w-full max-w-6xl grid-cols-1 gap-5 px-8 md:grid-cols-3">
        <div className="border border-zinc-700/80 bg-[#0e1116]/90 p-5 shadow-xl">
          <h2 className="border-b border-zinc-700 pb-2 text-lg font-bold text-amber-300">
            Driving & Transit
          </h2>
          <ul className="mt-3 space-y-1.5 text-xs leading-relaxed text-zinc-200">
            <li><strong className="text-white">W A S D</strong> — Drive, walk, or steer (Canadian LHD)</li>
            <li><strong className="text-white">F</strong> — Step out, re-enter car, or board TTC streetcar/bus</li>
            <li><strong className="text-white">E</strong> — Enter ground-floor storefront or talk to NPC</li>
            <li><strong className="text-white">C / M / R / H</strong> — Camera, minimap, rev engine, horn</li>
            <li><strong className="text-white">7</strong> — Accident rules, police settings & recovery menu</li>
          </ul>
        </div>

        <div className="border border-zinc-700/80 bg-[#0e1116]/90 p-5 shadow-xl">
          <h2 className="border-b border-zinc-700 pb-2 text-lg font-bold text-amber-300">
            NPC Bot vs. Interactive NPC
          </h2>
          <div className="mt-3 space-y-2.5 text-xs leading-relaxed text-zinc-200">
            <div className="flex items-start gap-2.5">
              <span className="mt-1 inline-block h-3.5 w-3.5 shrink-0 rounded-full border border-zinc-400 bg-zinc-600" />
              <div>
                <div className="font-bold text-zinc-100">Ambient NPC Bot (Crowd)</div>
                <p className="text-zinc-400">
                  Walks sidewalks, stops at red crosswalk signals, and cycles along road edges. Background life — cannot talk to.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-2.5">
              <span className="mt-1 inline-block h-3.5 w-3.5 shrink-0 rounded-full border border-white bg-amber-400" />
              <div>
                <div className="font-bold text-amber-300">Interactive NPC (Gold Marker)</div>
                <p className="text-zinc-300">
                  Has a glowing gold halo above their head. Press <strong className="text-white">E</strong> to talk, <strong className="text-white">J/K</strong> to spar, or stop to help if injured.
                </p>
              </div>
            </div>
          </div>
        </div>

        <div className="border border-zinc-700/80 bg-[#0e1116]/90 p-5 shadow-xl">
          <h2 className="border-b border-zinc-700 pb-2 text-lg font-bold text-amber-300">
            Accidents & Police Rules
          </h2>
          <ul className="mt-3 space-y-1.5 text-xs leading-relaxed text-zinc-200">
            <li><strong className="text-white">Hit a car:</strong> -20 Social Points & Toronto Police pursue you.</li>
            <li><strong className="text-white">Escape cops:</strong> -$100 CAD fine & +7 demerit points.</li>
            <li><strong className="text-white">Hit a pedestrian:</strong> Stop and help them to unlock a story!</li>
            <li><strong className="text-white">Storefronts:</strong> Built into building ground floors across downtown.</li>
          </ul>
          <div className="mt-3 flex items-center gap-1.5">
            {SLIDES.map((s, idx) => (
              <button
                key={s.src}
                type="button"
                aria-label={`View slide ${idx + 1}`}
                onClick={() => setSlideIdx(idx)}
                className={`h-1.5 flex-1 cursor-pointer transition-colors ${
                  idx === slideIdx ? 'bg-amber-400' : 'bg-zinc-600 hover:bg-zinc-400'
                }`}
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
