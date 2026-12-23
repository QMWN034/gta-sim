'use client';

import { useEffect, useState } from 'react';

const SLIDES = [
  {
    src: '/images/loading/skyline.jpg',
    caption: 'Lake Ontario Waterfront & Downtown Skyline',
  },
  {
    src: '/images/loading/gardiner.jpg',
    caption: 'Gardiner Expressway Eastbound at Sunset',
  },
  {
    src: '/images/loading/streetcar.jpg',
    caption: 'King Street West & 504 TTC Streetcar',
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
    <div className="fixed inset-0 z-50 flex flex-col justify-between overflow-hidden bg-[#0a0f17] font-sans text-zinc-100">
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
      <div className="absolute inset-0 bg-gradient-to-t from-[#0a0f17] via-[#0a0f17]/60 to-[#0a0f17]/45" />

      {/* Header */}
      <div className="relative z-10 flex items-center justify-between px-8 py-6">
        <div>
          <h1 className="font-display text-4xl font-bold tracking-tight text-white drop-shadow-md">
            Toronto Drive
          </h1>
          <p className="mt-1 text-sm text-zinc-300">{active.caption}</p>
        </div>

        <button
          type="button"
          onClick={onSkip}
          className="flex items-center gap-2.5 rounded-md bg-amber-400 px-5 py-2.5 font-display text-sm font-bold text-zinc-950 shadow-lg transition-colors hover:bg-amber-300 cursor-pointer whitespace-nowrap shrink-0"
        >
          <span>{ready ? 'Play Now' : 'Skip Loading'}</span>
          <kbd className="rounded bg-zinc-950/15 px-1.5 py-0.5 font-mono text-xs">7</kbd>
        </button>
      </div>

      {/* Bottom Guide Cards */}
      <div className="relative z-10 mx-auto mb-8 grid w-full max-w-6xl grid-cols-1 gap-4 px-8 md:grid-cols-3">
        <div className="rounded-lg bg-[#0f1520]/90 p-5 border border-white/10 shadow-xl">
          <h2 className="font-display text-lg font-bold text-amber-400">Drive &amp; Explore</h2>
          <ul className="mt-3 space-y-1.5 text-xs leading-relaxed text-zinc-200">
            <li><strong className="text-white">W A S D</strong> — Drive, walk, or steer on the right lane</li>
            <li><strong className="text-white">F</strong> — Exit car, hop into any gold-halo car, or board TTC</li>
            <li><strong className="text-white">P</strong> — Open your Phone (Delivery Job, 4 Cars, GPS)</li>
            <li><strong className="text-white">E</strong> — Enter storefront or talk to a gold-halo local</li>
            <li><strong className="text-white">7</strong> — Accident &amp; police rules menu</li>
          </ul>
        </div>

        <div className="rounded-lg bg-[#0f1520]/90 p-5 border border-white/10 shadow-xl">
          <h2 className="font-display text-lg font-bold text-amber-400">Gold Halos &amp; Bots</h2>
          <div className="mt-3 space-y-2.5 text-xs leading-relaxed text-zinc-200">
            <div>
              <div className="font-semibold text-white">Your 4 Parked Cars (Gold Halo)</div>
              <p className="text-zinc-400">
                BMW M340i, Honda Civic, Toyota RAV4, and Volvo XC60 wait in downtown parking lots. Walk up and press F to switch cars anytime.
              </p>
            </div>
            <div>
              <div className="font-semibold text-amber-300">Interactive Locals vs. Crowd Bots</div>
              <p className="text-zinc-400">
                Plain walkers and cyclists are background bots obeying lights. Locals with a gold ring overhead can talk, react, or unlock help stories.
              </p>
            </div>
          </div>
        </div>

        <div className="rounded-lg bg-[#0f1520]/90 p-5 border border-white/10 shadow-xl">
          <h2 className="font-display text-lg font-bold text-amber-400">Stores, Jobs &amp; Traffic</h2>
          <ul className="mt-3 space-y-1.5 text-xs leading-relaxed text-zinc-200">
            <li><strong className="text-white">Enterable Stores:</strong> Press E at Tim Hortons, Walmart, IKEA &amp; more to walk inside.</li>
            <li><strong className="text-white">Traffic Density:</strong> Switch Light, Normal, or Rush Hour gridlock anytime from HUD or Phone.</li>
            <li><strong className="text-white">Police &amp; Impound:</strong> Hits trigger pursuit; impound waits are 10s with full Phone access &amp; subtitles.</li>
          </ul>
          <div className="mt-4 flex items-center gap-1.5">
            {SLIDES.map((s, idx) => (
              <button
                key={s.src}
                type="button"
                aria-label={`View photo ${idx + 1}`}
                onClick={() => setSlideIdx(idx)}
                className={`h-1.5 flex-1 rounded-full cursor-pointer transition-colors ${
                  idx === slideIdx ? 'bg-amber-400' : 'bg-white/25 hover:bg-white/45'
                }`}
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
