export type NpcArchetype = 'roadman' | 'ttc_commuter' | 'barista' | 'raptors_fan';

export interface DialogueOption {
  key: '1' | '2' | '3';
  label: string;
  tone: 'nice' | 'chaotic' | 'fight';
  reply: string;
  lifeDelta: number;
  respectDelta: number;
  startsFight?: boolean;
}

export interface TorontoNpcProfile {
  id: number;
  name: string;
  archetype: NpcArchetype;
  spot: string;
  greeting: string;
  options: DialogueOption[];
}

const ARCHETYPES: Record<NpcArchetype, { names: string[]; greetings: string[]; options: DialogueOption[] }> = {
  roadman: {
    names: ['Kofi', 'Tariq', 'Devon', 'Manny'],
    greetings: [
      'Yo fam, watch the puffer, wallahi the Line 1 delay already had me cooked.',
      'Nyeah eh crodie, you got a lighter or you just spinning the block?',
      'Say less boss, why you parked like you own Front Street?',
    ],
    options: [
      {
        key: '1',
        label: 'Dap him up & offer a double-double',
        tone: 'nice',
        reply: 'Ahlie?! You a real one, bless up. Take care out here, mandem.',
        lifeDelta: 12,
        respectDelta: 15,
      },
      {
        key: '2',
        label: 'Ask about the best shawarma spot',
        tone: 'chaotic',
        reply: 'Garlic sauce extra, no salad, trust me—if you put lettuce on it I am personally offended.',
        lifeDelta: 5,
        respectDelta: 6,
      },
      {
        key: '3',
        label: 'Talk reckless & swing on him',
        tone: 'fight',
        reply: 'Ayo relax! Square up then, nobody touches the Moncler for free!',
        lifeDelta: -22,
        respectDelta: -18,
        startsFight: true,
      },
    ],
  },
  ttc_commuter: {
    names: ['Priya', 'Samira', 'Owen', 'Chloe'],
    greetings: [
      'Tell me the shuttle buses are actually moving or I am walking to Union.',
      'Excuse me, do you know if the Gardiner is backed up past Spadina?',
    ],
    options: [
      {
        key: '1',
        label: 'Give her a lift toward Union',
        tone: 'nice',
        reply: 'Oh my gosh, thank you! You just saved my entire shift.',
        lifeDelta: 14,
        respectDelta: 14,
      },
      {
        key: '2',
        label: 'Blame the signal tracks',
        tone: 'chaotic',
        reply: 'Every single time. At this point I am naming the pigeons.',
        lifeDelta: 4,
        respectDelta: 5,
      },
      {
        key: '3',
        label: 'Start beef over the last seat',
        tone: 'fight',
        reply: 'Excuse me?! Hands off, I have been standing since Eglinton!',
        lifeDelta: -16,
        respectDelta: -15,
        startsFight: true,
      },
    ],
  },
  barista: {
    names: ['Noah', 'Maya', 'Zoe', 'Liam'],
    greetings: [
      'Oat cortado or iced matcha? Either way it is nine bucks, no eye contact.',
      'Bro the line out the door is wild today, what is good?',
    ],
    options: [
      {
        key: '1',
        label: 'Tip big & hype up his shift',
        tone: 'nice',
        reply: 'W mans! First round on the house next time you slide through.',
        lifeDelta: 15,
        respectDelta: 12,
      },
      {
        key: '2',
        label: 'Order a plain cup of hot water',
        tone: 'chaotic',
        reply: 'Diabolical behavior. Respect for the commitment though.',
        lifeDelta: 3,
        respectDelta: 8,
      },
      {
        key: '3',
        label: 'Throw the cup & start a brawl',
        tone: 'fight',
        reply: 'Yo! Come around the counter and say that!',
        lifeDelta: -18,
        respectDelta: -20,
        startsFight: true,
      },
    ],
  },
  raptors_fan: {
    names: ['Jalen', 'Andre', 'Tessa', 'Rohan'],
    greetings: [
      'Jurassic Park is packed already, you think we are running the fourth tonight?',
      'Ayooo, clean whip! Sound system actually hitting or what?',
    ],
    options: [
      {
        key: '1',
        label: 'Hyped chant: "Let’s go Raptors!"',
        tone: 'nice',
        reply: 'That is what I am talking about! Good energy only tonight.',
        lifeDelta: 10,
        respectDelta: 16,
      },
      {
        key: '2',
        label: 'Ask where the cheap parking is',
        tone: 'chaotic',
        reply: 'Cheap parking downtown? Brother, dream bigger.',
        lifeDelta: 4,
        respectDelta: 4,
      },
      {
        key: '3',
        label: 'Trash-talk the squad & throw hands',
        tone: 'fight',
        reply: 'Say less, put your dukes up then!',
        lifeDelta: -25,
        respectDelta: -15,
        startsFight: true,
      },
    ],
  },
};

const ORDER: NpcArchetype[] = ['roadman', 'ttc_commuter', 'barista', 'raptors_fan'];

export function createTorontoNpcProfile(id: number, streetName: string): TorontoNpcProfile {
  const archetype = ORDER[id % ORDER.length];
  const spec = ARCHETYPES[archetype];
  const name = spec.names[id % spec.names.length];
  const greeting = spec.greetings[id % spec.greetings.length];
  return {
    id,
    name,
    archetype,
    spot: streetName || 'Bremner & York',
    greeting,
    options: spec.options,
  };
}

export function speakTorontoLine(text: string) {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.rate = 1.04;
    utter.pitch = 1.02;
    const voices = window.speechSynthesis.getVoices();
    const enCa = voices.find((v) => /en[-_](CA|GB)/i.test(v.lang));
    if (enCa) utter.voice = enCa;
    window.speechSynthesis.speak(utter);
  } catch {
    // Ignore blocked speech synthesis
  }
}
