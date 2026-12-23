export interface StoryChoice {
  key: '1' | '2' | '3';
  label: string;
  respectDelta: number;
  cashDelta: number;
  lifeDelta: number;
  demeritDelta: number;
  triggersPolice?: boolean;
  advancesTo?: string;
  outcomeText: string;
}

export interface PedStoryNode {
  id: string;
  title: string;
  prompt: string;
  speaker: string;
  choices: StoryChoice[];
}

export interface AccidentSettings {
  enabled: boolean;
  policeEnabled: boolean;
  pedStoryEnabled: boolean;
  strictSpeeding: boolean;
  carHitRespectLoss: number;
  escapeFineCad: number;
  escapeDemerits: number;
}

export const DEFAULT_ACCIDENT_SETTINGS: AccidentSettings = {
  enabled: true,
  policeEnabled: true,
  pedStoryEnabled: true,
  strictSpeeding: true,
  carHitRespectLoss: 20,
  escapeFineCad: 100,
  escapeDemerits: 7,
};

export const PED_ACCIDENT_STORY: Record<string, PedStoryNode> = {
  start: {
    id: 'start',
    title: 'Pedestrian Collision — Stop & Help',
    speaker: 'Injured Torontoman',
    prompt:
      'You bumped a pedestrian near the curb! Their coffee spilled across the sidewalk and they are clutching their knee. Stop to help them right now before witnesses call Toronto Police.',
    choices: [
      {
        key: '1',
        label: 'Step out, help them up & check for injuries',
        respectDelta: 6,
        cashDelta: 0,
        lifeDelta: 0,
        demeritDelta: 0,
        advancesTo: 'hospital',
        outcomeText: 'You kneel down beside them. "Thanks for stopping, most drivers just keep going."',
      },
      {
        key: '2',
        label: 'Call 911 EMS & wait calmly for paramedics',
        respectDelta: 12,
        cashDelta: -40,
        lifeDelta: 0,
        demeritDelta: 1,
        outcomeText:
          'Toronto Paramedics arrive, praise you for staying at the scene, and issue only a minor $40 administrative fee.',
      },
      {
        key: '3',
        label: 'Panic and speed away (hit & run)',
        respectDelta: -25,
        cashDelta: 0,
        lifeDelta: 0,
        demeritDelta: 4,
        triggersPolice: true,
        outcomeText: 'Bystanders yell your plate number! Toronto Police units are dispatched immediately.',
      },
    ],
  },
  hospital: {
    id: 'hospital',
    title: 'Help Them Recover',
    speaker: 'Injured Torontoman',
    prompt:
      '"My ankle hurts pretty bad, and my glasses cracked. Could you help me get checked out or cover a cab to St. Michael\'s?"',
    choices: [
      {
        key: '1',
        label: 'Give them $60 CAD for a Beck Taxi & new glasses',
        respectDelta: 16,
        cashDelta: -60,
        lifeDelta: 0,
        demeritDelta: 0,
        outcomeText:
          '"You\'re a real one — respect." They wave off witnesses and cancel the police call.',
      },
      {
        key: '2',
        label: 'Offer a personal ride to St. Michael\'s Hospital',
        respectDelta: 22,
        cashDelta: 0,
        lifeDelta: 10,
        demeritDelta: -1,
        outcomeText:
          'You drop them safely at St. Michael\'s emergency entrance. Word spreads downtown about your integrity!',
      },
      {
        key: '3',
        label: 'Apologize hastily and leave without helping',
        respectDelta: -18,
        cashDelta: 0,
        lifeDelta: 0,
        demeritDelta: 3,
        triggersPolice: true,
        outcomeText: 'Witnesses record your departure — a Toronto Police cruiser flips its sirens on!',
      },
    ],
  },
};
