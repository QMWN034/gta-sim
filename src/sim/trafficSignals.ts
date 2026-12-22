export type SignalColor = 'green' | 'yellow' | 'red';
export type RoadAxis = 'NS' | 'EW';

export interface DirectionSignal {
  through: SignalColor;
  left: SignalColor;
  pedWalk: boolean;
  pedFlash: boolean;
  isStopSign: boolean;
}

export interface IntersectionSignalSnapshot {
  ns: DirectionSignal;
  ew: DirectionSignal;
  isStopSign: boolean;
  phaseName: string;
}

const CYCLE_SEC = 33;

/**
 * Classifies a horizontal movement vector onto the North-South or East-West axis.
 */
export function axisOfVector(dx: number, dz: number): RoadAxis {
  return Math.abs(dz) >= Math.abs(dx) ? 'NS' : 'EW';
}

export function isIntersectionStopSign(nodeIdx: number): boolean {
  // Every 4th secondary intersection uses an all-way stop; major ones use 4-phase lights
  return nodeIdx % 4 === 3;
}

/**
 * Real 4-phase signal controller with protected left-turn arrows and all-red clearance.
 * Offset per intersection creates natural green-wave progression down avenues.
 */
export function getIntersectionPhase(nodeIdx: number, elapsedSec: number): IntersectionSignalSnapshot {
  const stopSign = isIntersectionStopSign(nodeIdx);
  if (stopSign) {
    return {
      isStopSign: true,
      phaseName: 'STOP',
      ns: { through: 'red', left: 'red', pedWalk: true, pedFlash: false, isStopSign: true },
      ew: { through: 'red', left: 'red', pedWalk: true, pedFlash: false, isStopSign: true },
    };
  }

  const offset = (nodeIdx * 4.3) % CYCLE_SEC;
  const t = (((elapsedSec + offset) % CYCLE_SEC) + CYCLE_SEC) % CYCLE_SEC;

  // Phase 1: NS Protected Left (0 - 4s)
  if (t < 4) {
    return {
      isStopSign: false,
      phaseName: 'NS_LEFT',
      ns: { through: 'red', left: 'green', pedWalk: false, pedFlash: false, isStopSign: false },
      ew: { through: 'red', left: 'red', pedWalk: false, pedFlash: false, isStopSign: false },
    };
  }
  // Phase 2: NS Through Green + Ped Walk (4 - 13s)
  if (t < 13) {
    return {
      isStopSign: false,
      phaseName: 'NS_GREEN',
      ns: { through: 'green', left: 'red', pedWalk: t < 10.5, pedFlash: t >= 10.5, isStopSign: false },
      ew: { through: 'red', left: 'red', pedWalk: false, pedFlash: false, isStopSign: false },
    };
  }
  // Phase 3: NS Yellow (13 - 15.5s)
  if (t < 15.5) {
    return {
      isStopSign: false,
      phaseName: 'NS_YELLOW',
      ns: { through: 'yellow', left: 'red', pedWalk: false, pedFlash: true, isStopSign: false },
      ew: { through: 'red', left: 'red', pedWalk: false, pedFlash: false, isStopSign: false },
    };
  }
  // Phase 4: All-Red Clearance (15.5 - 16.5s)
  if (t < 16.5) {
    return {
      isStopSign: false,
      phaseName: 'ALL_RED',
      ns: { through: 'red', left: 'red', pedWalk: false, pedFlash: false, isStopSign: false },
      ew: { through: 'red', left: 'red', pedWalk: false, pedFlash: false, isStopSign: false },
    };
  }
  // Phase 5: EW Protected Left (16.5 - 20.5s)
  if (t < 20.5) {
    return {
      isStopSign: false,
      phaseName: 'EW_LEFT',
      ns: { through: 'red', left: 'red', pedWalk: false, pedFlash: false, isStopSign: false },
      ew: { through: 'red', left: 'green', pedWalk: false, pedFlash: false, isStopSign: false },
    };
  }
  // Phase 6: EW Through Green + Ped Walk (20.5 - 29.5s)
  if (t < 29.5) {
    return {
      isStopSign: false,
      phaseName: 'EW_GREEN',
      ns: { through: 'red', left: 'red', pedWalk: false, pedFlash: false, isStopSign: false },
      ew: { through: 'green', left: 'red', pedWalk: t < 27, pedFlash: t >= 27, isStopSign: false },
    };
  }
  // Phase 7: EW Yellow (29.5 - 32s)
  if (t < 32) {
    return {
      isStopSign: false,
      phaseName: 'EW_YELLOW',
      ns: { through: 'red', left: 'red', pedWalk: false, pedFlash: false, isStopSign: false },
      ew: { through: 'yellow', left: 'red', pedWalk: false, pedFlash: true, isStopSign: false },
    };
  }
  // Phase 8: All-Red Clearance (32 - 33s)
  return {
    isStopSign: false,
    phaseName: 'ALL_RED',
    ns: { through: 'red', left: 'red', pedWalk: false, pedFlash: false, isStopSign: false },
    ew: { through: 'red', left: 'red', pedWalk: false, pedFlash: false, isStopSign: false },
  };
}

export function getDirectionSignal(nodeIdx: number, elapsedSec: number, axis: RoadAxis): DirectionSignal {
  const phase = getIntersectionPhase(nodeIdx, elapsedSec);
  return axis === 'NS' ? phase.ns : phase.ew;
}

export function signalHex(color: SignalColor): string {
  if (color === 'green') return '#22c55e';
  if (color === 'yellow') return '#f59e0b';
  return '#ef4444';
}
