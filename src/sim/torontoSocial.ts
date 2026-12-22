import voicePack from '@/config/voicePack.json';

export type NpcArchetype = 'roadman' | 'ttc_commuter' | 'barista' | 'raptors_fan';

export interface DialogueOption {
  key: '1' | '2' | '3';
  label: string;
  tone: 'nice' | 'chaotic' | 'fight';
  reply: string;
  lifeDelta: number;
  respectDelta: number;
  demeritDelta: number;
  startsFight?: boolean;
}

export interface TorontoNpcProfile {
  id: number;
  name: string;
  archetype: NpcArchetype;
  spot: string;
  ambientLine: string;
  greeting: string;
  voiceId: string;
  options: DialogueOption[];
}

const ARCHETYPES: Record<
  NpcArchetype,
  { names: string[]; voiceId: string; ambient: string[]; greetings: string[]; options: DialogueOption[] }
> = {
  roadman: {
    names: ['Kofi', 'Tariq', 'Devon', 'Manny', 'Jermaine', 'Sami'],
    voiceId: 'toronto-mandem-1',
    ambient: [
      'Wallahi fam, three 504 streetcars back-to-back and none of them stopping, nyeah eh?',
      'Crodie really pulled up to King West in a rented coupe acting like he owns OVO, ahlie?',
      'Say less bro, it is minus five outside and mans still got the iced coffee in hand.',
      'Yo check the fit though—clean puffer, fresh forces, no cap we outside.',
    ],
    greetings: [
      'Yo fam what’s good, you lost or you spinning the block for real?',
      'Nyeah eh crodie, clean whip! Where you sliding to right now?',
      'Say less boss, watch the fresh kicks—what’s the word downtown?',
    ],
    options: [
      {
        key: '1',
        label: 'Dap him up & grab him a double-double',
        tone: 'nice',
        reply: 'Ahlie?! Wallahi you a real one, bless up fam. Stay safe on the Gardiner.',
        lifeDelta: 12,
        respectDelta: 15,
        demeritDelta: -1,
      },
      {
        key: '2',
        label: 'Ask where the real shawarma spot is',
        tone: 'chaotic',
        reply: 'Extra garlic sauce, spicy, no lettuce—if they put lettuce on your wrap walk straight out.',
        lifeDelta: 5,
        respectDelta: 8,
        demeritDelta: 0,
      },
      {
        key: '3',
        label: 'Talk reckless & start swinging',
        tone: 'fight',
        reply: 'Ayo relax! Nobody talks like that on Front Street—square up then!',
        lifeDelta: -20,
        respectDelta: -15,
        demeritDelta: 4,
        startsFight: true,
      },
    ],
  },
  ttc_commuter: {
    names: ['Priya', 'Samira', 'Owen', 'Chloe', 'Nadia', 'Liam'],
    voiceId: 'toronto-ttc-3',
    ambient: [
      'Signal problems at St. Andrew again... honestly I should have just walked from Union.',
      'Why does Presto always decline right when the doors are closing?!',
      'Watch out for the streetcar tracks if you’re turning onto King, they’re slick today.',
    ],
    greetings: [
      'Hey! Please tell me the 510 Spadina is actually moving up ahead.',
      'Excuse me, is the Gardiner backed up all the way to Jameson again?',
    ],
    options: [
      {
        key: '1',
        label: 'Offer a ride toward Union Station',
        tone: 'nice',
        reply: 'Lifesaver! Seriously, you just saved me twenty minutes in the wind.',
        lifeDelta: 14,
        respectDelta: 14,
        demeritDelta: -1,
      },
      {
        key: '2',
        label: 'Roast the TTC shuttle buses together',
        tone: 'chaotic',
        reply: 'Three shuttle buses in a row and all of them say Out of Service—classic Toronto.',
        lifeDelta: 5,
        respectDelta: 7,
        demeritDelta: 0,
      },
      {
        key: '3',
        label: 'Shove past & start beef',
        tone: 'fight',
        reply: 'Excuse you?! Hands off, I have been waiting here since rush hour!',
        lifeDelta: -16,
        respectDelta: -14,
        demeritDelta: 3,
        startsFight: true,
      },
    ],
  },
  barista: {
    names: ['Noah', 'Maya', 'Zoe', 'Ethan', 'Aaliyah'],
    voiceId: 'toronto-ttc-3',
    ambient: [
      'Eight dollars for an oat cortado and people still tip twenty-five percent, downtown is wild.',
      'We ran out of almond croissants ten minutes ago and somebody nearly cried.',
    ],
    greetings: [
      'Yo welcome in—iced matcha or double espresso before you hit the DVP?',
      'Bro the line was wrapped around the block, what can I get started for you?',
    ],
    options: [
      {
        key: '1',
        label: 'Drop a big tip & hype the shift',
        tone: 'nice',
        reply: 'W mans! Next espresso is on the house whenever you roll through.',
        lifeDelta: 15,
        respectDelta: 12,
        demeritDelta: -1,
      },
      {
        key: '2',
        label: 'Order tap water in a fancy cup',
        tone: 'chaotic',
        reply: 'Diabolical move, honestly I respect the confidence.',
        lifeDelta: 4,
        respectDelta: 9,
        demeritDelta: 0,
      },
      {
        key: '3',
        label: 'Flip the tip jar & throw hands',
        tone: 'fight',
        reply: 'Yo! Come over here and try that again!',
        lifeDelta: -18,
        respectDelta: -18,
        demeritDelta: 4,
        startsFight: true,
      },
    ],
  },
  raptors_fan: {
    names: ['Jalen', 'Andre', 'Tessa', 'Rohan', 'Marcus'],
    voiceId: 'toronto-kingwest-2',
    ambient: [
      'Jurassic Park is already lit outside Scotiabank Arena, fourth quarter’s gonna be crazy!',
      'Bro paid forty bucks for parking just to watch us blow a fifteen-point lead.',
    ],
    greetings: [
      'Ayooo! You heading down to Bremner for tip-off or just flexing the car?',
      'We the North fam! Tell me you got us winning by double digits tonight.',
    ],
    options: [
      {
        key: '1',
        label: 'Chant "Let’s Go Raptors!" with him',
        tone: 'nice',
        reply: 'Yessir! Pure good energy down on Bremner tonight!',
        lifeDelta: 11,
        respectDelta: 16,
        demeritDelta: -1,
      },
      {
        key: '2',
        label: 'Ask where to find free downtown parking',
        tone: 'chaotic',
        reply: 'Free parking by Scotiabank? Crodie, you got better odds winning the 50/50 draw.',
        lifeDelta: 4,
        respectDelta: 6,
        demeritDelta: 0,
      },
      {
        key: '3',
        label: 'Trash-talk the team & swing',
        tone: 'fight',
        reply: 'Say less, put your hands up right now!',
        lifeDelta: -22,
        respectDelta: -15,
        demeritDelta: 5,
        startsFight: true,
      },
    ],
  },
};

const ORDER: NpcArchetype[] = ['roadman', 'ttc_commuter', 'barista', 'raptors_fan'];

export function createTorontoNpcProfile(id: number, streetName: string): TorontoNpcProfile {
  const archetype = ORDER[id % ORDER.length];
  const spec = ARCHETYPES[archetype];
  return {
    id,
    name: spec.names[id % spec.names.length],
    archetype,
    spot: streetName || 'Bremner & York',
    ambientLine: spec.ambient[id % spec.ambient.length],
    greeting: spec.greetings[id % spec.greetings.length],
    voiceId: spec.voiceId,
    options: spec.options,
  };
}

let activeAudio: HTMLAudioElement | null = null;

export async function playTorontoVoice(text: string, preferredVoiceId?: string) {
  if (typeof window === 'undefined') return;
  const chosenId = preferredVoiceId || voicePack.selectedVoiceId;
  const entry = voicePack.voices.find((v) => v.id === chosenId) ?? voicePack.voices[0];

  if (activeAudio) {
    activeAudio.pause();
    activeAudio = null;
  }

  // 1. Try ElevenLabs neural TTS route if configured in .env.local
  try {
    const res = await fetch('/api/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, voiceId: entry.elevenLabsVoiceId }),
    });
    if (res.ok && res.headers.get('content-type')?.includes('audio/')) {
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      activeAudio = audio;
      await audio.play();
      return;
    }
  } catch {
    // Fall through to saved repo sample or Web Speech
  }

  // 2. Try saved repo sample audio in public/voices/*.mp3 if user dropped files in
  if (entry.sampleFile) {
    try {
      const head = await fetch(entry.sampleFile, { method: 'HEAD' });
      if (head.ok) {
        const audio = new Audio(entry.sampleFile);
        activeAudio = audio;
        await audio.play();
        return;
      }
    } catch {
      // Fall through to browser speech
    }
  }

  // 3. Browser speech fallback with tuned pitch/rate
  if ('speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.rate = entry.rate ?? 1.05;
      utter.pitch = entry.pitch ?? 1.0;
      const voices = window.speechSynthesis.getVoices();
      const picked =
        voices.find((v) => /en[-_](CA|GB)/i.test(v.lang)) ??
        voices.find((v) => /en/i.test(v.lang));
      if (picked) utter.voice = picked;
      window.speechSynthesis.speak(utter);
    } catch {
      // Ignore autoplay blocks until first keypress/click
    }
  }
}

export type TorontoSfxKind = 'rev' | 'crash' | 'hit' | 'ttc_bell';
const clientSfxUrls = new Map<TorontoSfxKind, string>();
const clientSfxInflight = new Set<TorontoSfxKind>();

function playSynthFallback(kind: TorontoSfxKind) {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);

    const now = ctx.currentTime;
    if (kind === 'rev') {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(75, now);
      osc.frequency.exponentialRampToValueAtTime(220, now + 0.45);
      osc.frequency.exponentialRampToValueAtTime(110, now + 0.9);
      gain.gain.setValueAtTime(0.14, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.95);
      osc.start(now);
      osc.stop(now + 0.95);
    } else if (kind === 'crash') {
      osc.type = 'square';
      osc.frequency.setValueAtTime(130, now);
      osc.frequency.exponentialRampToValueAtTime(34, now + 0.4);
      gain.gain.setValueAtTime(0.22, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
      osc.start(now);
      osc.stop(now + 0.42);
    } else if (kind === 'ttc_bell') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(880, now);
      gain.gain.setValueAtTime(0.16, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.5);
      osc.start(now);
      osc.stop(now + 0.5);
    } else {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(150, now);
      osc.frequency.exponentialRampToValueAtTime(45, now + 0.18);
      gain.gain.setValueAtTime(0.24, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
      osc.start(now);
      osc.stop(now + 0.2);
    }
  } catch {
    // Ignore audio context blocks
  }
}

export async function playTorontoSfx(kind: TorontoSfxKind) {
  if (typeof window === 'undefined') return;
  const cachedUrl = clientSfxUrls.get(kind);
  if (cachedUrl) {
    const a = new Audio(cachedUrl);
    a.volume = 0.75;
    a.play().catch(() => {});
    return;
  }

  if (clientSfxInflight.has(kind)) return;
  clientSfxInflight.add(kind);

  try {
    const res = await fetch('/api/sfx', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind }),
    });
    if (res.ok && res.headers.get('content-type')?.includes('audio/')) {
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      clientSfxUrls.set(kind, url);
      const a = new Audio(url);
      a.volume = 0.75;
      await a.play();
      return;
    }
  } catch {
    // Fall back to synth
  } finally {
    clientSfxInflight.delete(kind);
  }

  playSynthFallback(kind);
}

export function playCarHorn() {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    for (const freq of [392, 494]) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, now);
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1400, now);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.08, now + 0.025);
      gain.gain.setValueAtTime(0.08, now + 0.28);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.38);
    }
  } catch {
    // Ignore audio context autoplay blocks
  }
}

