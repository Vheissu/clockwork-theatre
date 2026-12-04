// Shared dimensions for the stage and the machine. Units are stage units:
// the opening is 16 wide, the floor is y = 0, and the marble is 0.3 in radius.

export const DT = 1 / 240; // fixed simulation step
export const G = 9.8;
export const MARBLE_R = 0.3;
export const MARBLE_MASS = 1;
export const MARBLE_INERTIA = 0.4 * MARBLE_MASS * MARBLE_R * MARBLE_R; // solid glass sphere

// Bell strikes only count when the impact is audible and clearly separate.
export const STRIKE_MIN_SPEED = 1.05; // approach speed along the contact normal
export const STRIKE_MIN_GAP = 0.22; // seconds between two counted strikes

export const MAX_SIM_TIME = 26; // seconds of stage time before we call it

export const STAGE = {
  xMin: -8,
  xMax: 8,
  floorY: 0,
  ceilY: 6.4,
  valanceY: 5.0, // nothing on the stage may rise behind the paper valance
  // The catch well in the floor at stage right. The pulley linkage hangs in it.
  well: { x0: 5.55, x1: 7.15, depth: 1.15 },
  bell: {
    x: 2.6,
    y: 1.7,
    r: 0.62,
    pivotY: 3.7,
    // The bell hangs against a stay on its left, so it can only swing away.
    stayLeft: 0.03,
    stayRight: 0.4,
  },
  moon: {
    x: 0.2,
    restY: 2.5,
    topPulley: { x: 0.2, y: 4.85 },
    raisedRise: 1.2,
    maxRise: 1.6,
  },
  pulley: { x: 7.72, y: 3.5, r: 0.3 },
  // The linkage is a bell-crank in the catch well. Its long arm ties to the
  // thread; a little slack in the thread means the moon starts to rise only
  // once the crank has swung a short way.
  crank: { x: 7.2, y: 0.4, armLen: 2.9, maxAngle: 0.55, slack: 0.22 },
  battenY: 4.85,
};

// Striker slots. A striker is a see-saw with a mallet: the marble lands on the
// long arm, the arm tips, and the mallet rings the bell. The geometry of each
// slot is fixed so the mallet always meets the bell; a layout only chooses
// which slot a striker occupies.
//   above / below       - for a marble travelling right
//   above-left / below-left - for a marble travelling left
export const STRIKER_SLOTS = {
  above: { pivotX: 1.65, pivotY: 2.9, armMin: 0, armMax: 2.3, mallet: { x: 0.95, y: -0.25 }, zone: { x0: 1.9, x1: 3.7, y: 2.9 } },
  below: { pivotX: 3.55, pivotY: 0.5, armMin: -1.15, armMax: 2.3, mallet: { x: -0.95, y: 0.25 }, zone: { x0: 3.8, x1: 5.6, y: 0.5 } },
  'above-left': { pivotX: 3.55, pivotY: 2.9, armMin: -2.3, armMax: 0, mallet: { x: -0.95, y: -0.25 }, zone: { x0: 1.5, x1: 3.3, y: 2.9 } },
  'below-left': { pivotX: 1.65, pivotY: 0.5, armMin: -2.3, armMax: 1.15, mallet: { x: 0.95, y: 0.25 }, zone: { x0: 0.6, x1: 2.4, y: 0.5 } },
};

export const MALLET_R = 0.17;
export const MALLET_GAP = 0.16; // resting clearance between a mallet and the bell
export const BELL_SWING_MAX = 0.1; // radians; the bell hangs on a stiff mount
