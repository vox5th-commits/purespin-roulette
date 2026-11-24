import { EUROPEAN_WHEEL_SEQUENCE, POCKET_ARC, POCKET_COUNT } from './constants';

export type SpinPhase =
  | 'idle'
  | 'rim_orbit'
  | 'gravity_drop'
  | 'deflector_chaos'
  | 'settled';

export type PhysicsImpactKind = 'deflector' | 'fret' | 'pocket_drop';

export interface PhysicsImpactEvent {
  kind: PhysicsImpactKind;
  intensity: number; // 0..1 normalized impact energy
}

/**
 * Shared physical dimensions (in Three.js world units) used by both the 3D wheel geometry
 * and the physics simulation so ball contact with the track, apron, deflectors, and pockets
 * is 100% geometrically exact.
 */
export const WHEEL_DIMENSIONS = {
  OUTER_RADIUS: 4.55,
  TRACK_RADIUS: 3.92,
  TRACK_Y: 1.08,
  APRON_OUTER_R: 3.78,
  APRON_INNER_R: 2.86,
  DEFLECTOR_R: 3.30,
  DEFLECTOR_COUNT: 8,
  NUMBER_RING_OUTER_R: 2.84,
  NUMBER_RING_INNER_R: 2.24,
  POCKET_OUTER_R: 2.24,
  POCKET_CENTER_R: 1.88,
  POCKET_INNER_R: 1.54,
  POCKET_Y: 0.24,
  BALL_RADIUS: 0.105,
} as const;

/**
 * Evaluates the continuous height (Y) of the mahogany bowl/apron/rotor surface at radius r.
 * Ball center rests at `bowlSurfaceY(r) + BALL_RADIUS`.
 */
export function bowlSurfaceY(r: number): number {
  const {
    TRACK_RADIUS,
    TRACK_Y,
    APRON_OUTER_R,
    APRON_INNER_R,
    POCKET_OUTER_R,
    POCKET_CENTER_R,
    POCKET_Y,
  } = WHEEL_DIMENSIONS;

  if (r >= TRACK_RADIUS) {
    return TRACK_Y - WHEEL_DIMENSIONS.BALL_RADIUS;
  }
  if (r >= APRON_OUTER_R) {
    // Lip drop-off from upper wooden ball track onto sloped apron
    const t = (TRACK_RADIUS - r) / (TRACK_RADIUS - APRON_OUTER_R);
    return (
      TRACK_Y -
      WHEEL_DIMENSIONS.BALL_RADIUS -
      t * 0.10
    );
  }
  if (r >= APRON_INNER_R) {
    // Smoothly sloped mahogany apron where 8 diamond deflectors sit
    const t = (APRON_OUTER_R - r) / (APRON_OUTER_R - APRON_INNER_R);
    const yStart = TRACK_Y - WHEEL_DIMENSIONS.BALL_RADIUS - 0.10;
    const yEnd = 0.56;
    return yStart + (yEnd - yStart) * (t * 0.85 + t * t * 0.15);
  }
  if (r >= POCKET_OUTER_R) {
    // Sloped number ring leading down to pocket trough
    const t = (APRON_INNER_R - r) / (APRON_INNER_R - POCKET_OUTER_R);
    return 0.56 + (0.31 - 0.56) * t;
  }
  // Pocket bed trough (lowest at POCKET_CENTER_R)
  const distFromCenter = Math.abs(r - POCKET_CENTER_R);
  const dishLift = Math.min(0.08, distFromCenter * distFromCenter * 0.55);
  return POCKET_Y + dishLift;
}

export function normalizeAngle(angle: number): number {
  const twoPi = Math.PI * 2;
  let a = angle % twoPi;
  if (a < 0) a += twoPi;
  return a;
}

/**
 * Signed shortest angular difference (target - current) in [-PI, PI].
 */
export function shortestAngleDiff(target: number, current: number): number {
  let diff = (target - current) % (Math.PI * 2);
  if (diff > Math.PI) diff -= Math.PI * 2;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

/**
 * Computes the rotor-local angle for the center of pocket `index` (0..36).
 * Pocket 0 is at angle 0, advancing clockwise (negative math angle when viewed from +Y,
 * or positive index offset aligned with Three.js rotation.y).
 *
 * Convention:
 * In Three.js right-handed coordinates (+Y up):
 *   x = r * sin(theta), z = r * cos(theta)
 *   Increasing theta rotates CCW when viewed from +Y (matching `rotor.rotation.y += wheelOmega * dt`).
 *   Clockwise sequence `0, 32, 15, ...` advances in NEGATIVE theta:
 *   localPocketAngle(i) = -i * POCKET_ARC.
 */
export function getLocalPocketAngle(pocketIndex: number): number {
  return normalizeAngle(-pocketIndex * POCKET_ARC);
}

/**
 * Given a world-space ball angle and rotor Y-rotation `wheelAngle`, returns the exact pocket index
 * (0..36) directly beneath the ball.
 */
export function pocketIndexFromAngles(
  ballAngle: number,
  wheelAngle: number
): number {
  const localAngle = normalizeAngle(ballAngle - wheelAngle);
  // Since localPocketAngle(i) = normalizeAngle(-i * POCKET_ARC),
  // clockwise offset from pocket 0 is normalizeAngle(-localAngle).
  const cwAngle = normalizeAngle(-localAngle);
  const rawIdx = Math.round(cwAngle / POCKET_ARC) % POCKET_COUNT;
  return (rawIdx + POCKET_COUNT) % POCKET_COUNT;
}

export interface RoulettePhysicsState {
  phase: SpinPhase;
  /** Counter-clockwise rotor rotation in radians (always increases) */
  wheelAngle: number;
  /** Rotor angular velocity in rad/s (> 0 = CCW) */
  wheelOmega: number;
  /** Ball world azimuth angle in radians */
  ballAngle: number;
  /** Ball angular velocity in rad/s (< 0 = CW counter-rotation) */
  ballOmega: number;
  /** Ball radial distance from wheel center */
  ballRadius: number;
  /** Ball radial velocity */
  ballVr: number;
  /** Ball vertical center height above y = 0 */
  ballY: number;
  /** Ball vertical velocity */
  ballVy: number;
  /** Elapsed time since spin launch (seconds) */
  spinElapsed: number;
  /** Internal deterministic PRNG state so physics can be tested deterministically */
  rngState: number;
  /** Last pocket index crossed during chaos phase (for fret clack detection) */
  lastCrossedPocket: number;
  /** Cooldown to prevent duplicate deflector hits on same diamond */
  deflectorCooldown: number;
  /** Number of fret bounces occurred during chaos */
  fretBounceCount: number;
  /** Settled pocket index (0..36) once phase === 'settled', else null */
  settledPocketIndex: number | null;
  /** Settled European wheel number (0..36) once phase === 'settled', else null */
  winningNumber: number | null;
  /** Whether the ball is actively touching the wooden/metal surface (drives rolling audio) */
  isTouchingSurface: boolean;
  /** Instantaneous linear surface speed (used by audio friction synth) */
  surfaceSpeed: number;
}

export function createInitialPhysicsState(seed = 1337): RoulettePhysicsState {
  const defaultPocketIdx = 0;
  const wheelAngle = 0;
  const pocketAngle = wheelAngle + getLocalPocketAngle(defaultPocketIdx);
  const r = WHEEL_DIMENSIONS.POCKET_CENTER_R;
  return {
    phase: 'idle',
    wheelAngle,
    wheelOmega: 0.42, // Gentle showroom idle rotation (CCW)
    ballAngle: pocketAngle,
    ballOmega: 0.42,
    ballRadius: r,
    ballVr: 0,
    ballY: bowlSurfaceY(r) + WHEEL_DIMENSIONS.BALL_RADIUS,
    ballVy: 0,
    spinElapsed: 0,
    rngState: seed >>> 0 || 1,
    lastCrossedPocket: defaultPocketIdx,
    deflectorCooldown: 0,
    fretBounceCount: 0,
    settledPocketIndex: defaultPocketIdx,
    winningNumber: EUROPEAN_WHEEL_SEQUENCE[defaultPocketIdx],
    isTouchingSurface: true,
    surfaceSpeed: 0,
  };
}

/** Fast deterministic xorshift32 PRNG returning [0, 1) */
function nextRand(state: RoulettePhysicsState): number {
  let x = state.rngState >>> 0;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  state.rngState = x >>> 0 || 1;
  return (state.rngState >>> 0) / 4294967296;
}

/**
 * Launches a fresh realistic European roulette spin.
 * Wheel accelerates smoothly CCW while the ivory ball launches CW along the upper outer mahogany track.
 */
export function launchSpin(
  state: RoulettePhysicsState,
  seed?: number
): RoulettePhysicsState {
  const next: RoulettePhysicsState = {
    ...state,
    rngState:
      seed !== undefined
        ? (seed >>> 0) || 1
        : ((Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0) || 1,
  };

  const r1 = nextRand(next);
  const r2 = nextRand(next);
  const r3 = nextRand(next);

  next.phase = 'rim_orbit';
  next.wheelOmega = 1.85 + r1 * 0.45; // Crisp dealer spin CCW (rad/s)
  next.ballAngle = normalizeAngle(r2 * Math.PI * 2);
  next.ballOmega = -(11.8 + r3 * 2.6); // Fast CW launch along outer track
  next.ballRadius = WHEEL_DIMENSIONS.TRACK_RADIUS;
  next.ballVr = 0;
  next.ballY =
    bowlSurfaceY(WHEEL_DIMENSIONS.TRACK_RADIUS) + WHEEL_DIMENSIONS.BALL_RADIUS;
  next.ballVy = 0;
  next.spinElapsed = 0;
  next.lastCrossedPocket = pocketIndexFromAngles(next.ballAngle, next.wheelAngle);
  next.deflectorCooldown = 0;
  next.fretBounceCount = 0;
  next.settledPocketIndex = null;
  next.winningNumber = null;
  next.isTouchingSurface = true;
  next.surfaceSpeed = Math.abs(next.ballOmega) * next.ballRadius;

  return next;
}

const SUBSTEP_MAX_DT = 1 / 120;
const GRAVITY = 26.0;
const DROP_OMEGA_THRESHOLD = 5.15;

/**
 * Advances the roulette physics simulation by `dt` seconds using fixed-size substeps
 * for rock-solid collision stability across 60fps GPUs and software-WebGL renderers.
 * Returns any discrete impact events emitted during this step (for Web Audio clacks).
 */
export function stepRoulettePhysics(
  state: RoulettePhysicsState,
  rawDt: number
): PhysicsImpactEvent[] {
  const clampedDt = Math.min(Math.max(rawDt, 0), 0.35);
  if (clampedDt === 0) return [];

  const impacts: PhysicsImpactEvent[] = [];
  const substeps = Math.max(1, Math.ceil(clampedDt / SUBSTEP_MAX_DT));
  const dt = clampedDt / substeps;

  for (let s = 0; s < substeps; s++) {
    stepSingleSubstep(state, dt, impacts);
  }

  return impacts;
}

function stepSingleSubstep(
  state: RoulettePhysicsState,
  dt: number,
  impacts: PhysicsImpactEvent[]
): void {
  // Always rotate wheel counter-clockwise (positive wheelAngle)
  if (state.phase === 'idle') {
    state.wheelOmega += (0.42 - state.wheelOmega) * Math.min(1, dt * 1.5);
    state.wheelAngle = normalizeAngle(state.wheelAngle + state.wheelOmega * dt);
    if (state.settledPocketIndex !== null) {
      state.ballAngle = normalizeAngle(
        state.wheelAngle + getLocalPocketAngle(state.settledPocketIndex)
      );
      state.ballOmega = state.wheelOmega;
      state.ballRadius = WHEEL_DIMENSIONS.POCKET_CENTER_R;
      state.ballY =
        bowlSurfaceY(state.ballRadius) + WHEEL_DIMENSIONS.BALL_RADIUS;
    }
    state.surfaceSpeed = 0;
    state.isTouchingSurface = true;
    return;
  }

  state.spinElapsed += dt;

  // Gradual realistic bearing drag on the heavy brass/mahogany rotor
  const targetMinRotorSpeed = state.phase === 'settled' ? 0.55 : 0.92;
  const rotorDrag = state.phase === 'settled' ? 0.24 : 0.075;
  state.wheelOmega = Math.max(
    targetMinRotorSpeed,
    state.wheelOmega * Math.exp(-rotorDrag * dt)
  );
  state.wheelAngle = normalizeAngle(state.wheelAngle + state.wheelOmega * dt);

  if (state.deflectorCooldown > 0) {
    state.deflectorCooldown = Math.max(0, state.deflectorCooldown - dt);
  }

  // PHASE 1: High-Speed Rim Orbit (centrifugal force pins ball to outer wooden track)
  if (state.phase === 'rim_orbit') {
    // Aerodynamic + rolling track friction smoothly decelerates ball
    const drag = 0.25 + 0.012 * Math.abs(state.ballOmega);
    state.ballOmega *= Math.exp(-drag * dt);
    // Slight linear rolling friction ensures finite exit time
    if (state.ballOmega < 0) {
      state.ballOmega = Math.min(0, state.ballOmega + 0.34 * dt);
    }

    state.ballAngle = normalizeAngle(state.ballAngle + state.ballOmega * dt);
    state.ballRadius = WHEEL_DIMENSIONS.TRACK_RADIUS;
    state.ballY =
      bowlSurfaceY(state.ballRadius) + WHEEL_DIMENSIONS.BALL_RADIUS;
    state.ballVy = 0;
    state.isTouchingSurface = true;
    state.surfaceSpeed = Math.abs(state.ballOmega) * state.ballRadius;

    if (Math.abs(state.ballOmega) <= DROP_OMEGA_THRESHOLD) {
      state.phase = 'gravity_drop';
      state.ballVr = -0.35;
    }
    return;
  }

  // PHASE 2: Gravity Drop (spiraling inward down the angled mahogany apron)
  if (state.phase === 'gravity_drop') {
    // Centrifugal outward push vs inward gravity slope acceleration
    const centrifugal = state.ballOmega * state.ballOmega * state.ballRadius * 0.068;
    const slopeGravity = 3.95;
    const radialAccel = centrifugal - slopeGravity;

    state.ballVr += radialAccel * dt;
    state.ballVr *= Math.exp(-0.9 * dt);
    state.ballVr = Math.max(-2.6, Math.min(0.4, state.ballVr));
    state.ballRadius += state.ballVr * dt;

    // Gentle conservation of angular momentum partial boost + friction
    state.ballOmega *= Math.exp(-0.22 * dt);
    state.ballAngle = normalizeAngle(state.ballAngle + state.ballOmega * dt);

    const floorY = bowlSurfaceY(state.ballRadius) + WHEEL_DIMENSIONS.BALL_RADIUS;
    state.ballY = floorY;
    state.ballVy = 0;
    state.isTouchingSurface = true;
    state.surfaceSpeed = Math.hypot(
      state.ballOmega * state.ballRadius,
      state.ballVr
    );

    // Check proximity to the 8 metallic diamond deflectors mounted at DEFLECTOR_R
    if (
      Math.abs(state.ballRadius - WHEEL_DIMENSIONS.DEFLECTOR_R) < 0.16 &&
      state.deflectorCooldown <= 0
    ) {
      const deflectorArc = (Math.PI * 2) / WHEEL_DIMENSIONS.DEFLECTOR_COUNT;
      const offsetInArc = state.ballAngle % deflectorArc;
      const distToDeflector = Math.min(
        offsetInArc,
        deflectorArc - offsetInArc
      );
      if (distToDeflector < 0.11) {
        // Strike diamond deflector -> transition into chaos phase!
        const impactStrength = Math.min(
          1,
          Math.abs(state.ballOmega) / 5.5 + 0.25
        );
        impacts.push({ kind: 'deflector', intensity: impactStrength });
        state.deflectorCooldown = 0.22;
        state.phase = 'deflector_chaos';

        // Unpredictable realistic deflection
        const jitter = (nextRand(state) - 0.5) * 2.2;
        state.ballOmega = state.ballOmega * (0.48 + nextRand(state) * 0.28) + jitter;
        state.ballVr = -1.35 - nextRand(state) * 0.95;
        state.ballVy = 1.65 + nextRand(state) * 1.1;
        state.lastCrossedPocket = pocketIndexFromAngles(
          state.ballAngle,
          state.wheelAngle
        );
        return;
      }
    }

    // If ball slipped cleanly between diamonds and reaches the inner apron edge, enter chaos
    if (state.ballRadius <= WHEEL_DIMENSIONS.APRON_INNER_R) {
      state.phase = 'deflector_chaos';
      state.ballVy = 0.85 + nextRand(state) * 0.65;
      state.lastCrossedPocket = pocketIndexFromAngles(
        state.ballAngle,
        state.wheelAngle
      );
    }
    return;
  }

  // PHASE 3: Diamond Deflector & Brass Fret Chaos
  if (state.phase === 'deflector_chaos') {
    // Radial pull toward the recessed pocket trough
    const radialTarget = WHEEL_DIMENSIONS.POCKET_CENTER_R;
    const radialError = radialTarget - state.ballRadius;
    const radialSpring =
      state.ballRadius > WHEEL_DIMENSIONS.POCKET_OUTER_R ? -4.8 : radialError * 14.0;

    state.ballVr += radialSpring * dt;
    state.ballVr *= Math.exp(-2.8 * dt);
    state.ballRadius += state.ballVr * dt;

    // Prevent ball from escaping back up above apron or clipping into central turret cone
    if (state.ballRadius < WHEEL_DIMENSIONS.POCKET_INNER_R) {
      state.ballRadius = WHEEL_DIMENSIONS.POCKET_INNER_R;
      state.ballVr = Math.abs(state.ballVr) * 0.45 + 0.25;
      if (state.ballVy < 0.4) state.ballVy = 0.7;
    } else if (state.ballRadius > WHEEL_DIMENSIONS.APRON_OUTER_R) {
      state.ballRadius = WHEEL_DIMENSIONS.APRON_OUTER_R;
      state.ballVr = -Math.abs(state.ballVr) * 0.5;
    }

    // Secondary deflector bounce if ball bounced high back near deflector ring
    if (
      Math.abs(state.ballRadius - WHEEL_DIMENSIONS.DEFLECTOR_R) < 0.14 &&
      state.deflectorCooldown <= 0
    ) {
      const deflectorArc = (Math.PI * 2) / WHEEL_DIMENSIONS.DEFLECTOR_COUNT;
      const offsetInArc = state.ballAngle % deflectorArc;
      const distToDeflector = Math.min(offsetInArc, deflectorArc - offsetInArc);
      if (distToDeflector < 0.1) {
        impacts.push({ kind: 'deflector', intensity: 0.72 });
        state.deflectorCooldown = 0.24;
        state.ballOmega *= 0.6;
        state.ballVr = -1.4;
        state.ballVy = Math.max(state.ballVy, 1.3);
      }
    }

    // Relative angular velocity wrt spinning rotor pulls ball toward rotor velocity
    const relOmega = state.ballOmega - state.wheelOmega;
    const inPocketZone = state.ballRadius <= WHEEL_DIMENSIONS.POCKET_OUTER_R + 0.12;
    const angularCoupling = inPocketZone ? 2.45 : 0.75;
    state.ballOmega -= relOmega * angularCoupling * dt;
    state.ballAngle = normalizeAngle(state.ballAngle + state.ballOmega * dt);

    // Vertical gravity and surface bounce
    state.ballVy -= GRAVITY * dt;
    state.ballY += state.ballVy * dt;

    const floorY = bowlSurfaceY(state.ballRadius) + WHEEL_DIMENSIONS.BALL_RADIUS;
    if (state.ballY <= floorY) {
      state.ballY = floorY;
      if (state.ballVy < -0.55) {
        const bounceIntensity = Math.min(1, Math.abs(state.ballVy) / 3.8);
        state.ballVy = -state.ballVy * (0.36 + nextRand(state) * 0.14);
        if (inPocketZone && bounceIntensity > 0.22) {
          impacts.push({ kind: 'fret', intensity: bounceIntensity * 0.75 });
        }
      } else {
        state.ballVy = 0;
      }
      state.isTouchingSurface = true;
    } else {
      state.isTouchingSurface = false;
    }

    // Detect crossing brass pocket frets while inside the pocket ring
    if (inPocketZone) {
      const currentPocket = pocketIndexFromAngles(
        state.ballAngle,
        state.wheelAngle
      );
      if (currentPocket !== state.lastCrossedPocket) {
        state.lastCrossedPocket = currentPocket;
        state.fretBounceCount += 1;

        const relSpeed = Math.abs(state.ballOmega - state.wheelOmega);
        const fretIntensity = Math.min(1, Math.max(0.18, relSpeed / 5.2));
        impacts.push({ kind: 'fret', intensity: fretIntensity });

        // Realistic fret hop & energy loss
        state.ballVy = Math.max(
          state.ballVy,
          Math.min(1.6, 0.38 + relSpeed * 0.22 + nextRand(state) * 0.25)
        );
        state.ballVr += (nextRand(state) - 0.5) * 0.55;
        // Drag relative velocity toward rotor velocity on each fret strike
        state.ballOmega =
          state.wheelOmega + (state.ballOmega - state.wheelOmega) * 0.74;
      }
    }

    state.surfaceSpeed = state.isTouchingSurface
      ? Math.abs(state.ballOmega - state.wheelOmega) * state.ballRadius
      : 0;

    // Settlement condition: ball is inside pocket trough with low relative velocity and low vertical bounce
    const relOmegaNow = Math.abs(state.ballOmega - state.wheelOmega);
    const settledInPocket =
      state.ballRadius <= WHEEL_DIMENSIONS.POCKET_OUTER_R + 0.04 &&
      relOmegaNow < 0.95 &&
      Math.abs(state.ballVy) < 0.75 &&
      Math.abs(state.ballVr) < 0.65 &&
      (state.fretBounceCount >= 2 || state.spinElapsed > 6.0);

    // Safety cap so no spin ever drags beyond 10.5 seconds
    const forceSettle = state.spinElapsed > 10.2;

    if (settledInPocket || forceSettle) {
      const winningIdx = pocketIndexFromAngles(state.ballAngle, state.wheelAngle);
      state.phase = 'settled';
      state.settledPocketIndex = winningIdx;
      state.winningNumber = EUROPEAN_WHEEL_SEQUENCE[winningIdx];
      state.ballVy = 0;
      state.ballVr = 0;
      state.isTouchingSurface = true;
      state.surfaceSpeed = 0;
      impacts.push({ kind: 'pocket_drop', intensity: 0.95 });
    }
    return;
  }

  // PHASE 4: Pocket Settlement (co-rotates locked with rotor while smoothly centering in pocket)
  if (state.phase === 'settled' && state.settledPocketIndex !== null) {
    // Advance with rotor so steady-state tracking error is zero
    const carriedAngle = normalizeAngle(state.ballAngle + state.wheelOmega * dt);
    const targetAngle = normalizeAngle(
      state.wheelAngle + getLocalPocketAngle(state.settledPocketIndex)
    );
    const diff = shortestAngleDiff(targetAngle, carriedAngle);
    state.ballAngle = normalizeAngle(
      carriedAngle + diff * Math.min(1, dt * 18)
    );
    state.ballOmega = state.wheelOmega;
    state.ballRadius +=
      (WHEEL_DIMENSIONS.POCKET_CENTER_R - state.ballRadius) *
      Math.min(1, dt * 14);
    state.ballY =
      bowlSurfaceY(state.ballRadius) + WHEEL_DIMENSIONS.BALL_RADIUS;
    state.ballVy = 0;
    state.surfaceSpeed = 0;
    state.isTouchingSurface = true;
  }
}
