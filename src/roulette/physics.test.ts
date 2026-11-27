import test from 'node:test';
import assert from 'node:assert/strict';
import { EUROPEAN_WHEEL_SEQUENCE } from './constants';
import {
  MAX_BALL_CENTER_RADIUS,
  WHEEL_DIMENSIONS,
  bowlSurfaceY,
  createInitialPhysicsState,
  getLocalPocketAngle,
  launchSpin,
  normalizeAngle,
  pocketIndexFromAngles,
  shortestAngleDiff,
  stepRoulettePhysics,
  type PhysicsImpactKind,
  type SpinPhase,
} from './physics';

test('pocketIndexFromAngles round-trips every single European pocket cleanly', () => {
  const testWheelAngles = [0, 0.73, 2.41, 5.18];
  for (const wheelAngle of testWheelAngles) {
    for (let idx = 0; idx < 37; idx++) {
      const worldBallAngle = normalizeAngle(wheelAngle + getLocalPocketAngle(idx));
      const computedIdx = pocketIndexFromAngles(worldBallAngle, wheelAngle);
      assert.equal(
        computedIdx,
        idx,
        `Mismatch at pocket idx=${idx}, wheelAngle=${wheelAngle}`
      );
    }
  }
});

test('multi-stage spin traverses all 4 realistic physics phases, counter-rotates, emits impacts, and locks to winning pocket', () => {
  const initial = createInitialPhysicsState(4242);
  const state = launchSpin(initial, 98765);

  assert.equal(state.phase, 'rim_orbit');
  assert.ok(state.wheelOmega > 0, 'Wheel must spin counter-clockwise (+omega)');
  assert.ok(state.ballOmega < 0, 'Ball must launch clockwise (-omega)');

  const seenPhases = new Set<SpinPhase>([state.phase]);
  const seenImpacts = new Set<PhysicsImpactKind>();

  const dt = 1 / 60;
  let totalTime = 0;
  const getPhase = (): SpinPhase => state.phase;
  while (getPhase() !== 'settled' && totalTime < 16) {
    const events = stepRoulettePhysics(state, dt);
    seenPhases.add(getPhase());
    for (const ev of events) {
      seenImpacts.add(ev.kind);
    }
    totalTime += dt;
  }

  assert.equal(getPhase(), 'settled', 'Ball must settle within 16 seconds');
  assert.ok(seenPhases.has('rim_orbit'), 'Must include rim_orbit phase');
  assert.ok(seenPhases.has('gravity_drop'), 'Must include gravity_drop phase');
  assert.ok(
    seenPhases.has('deflector_chaos'),
    'Must include deflector_chaos phase'
  );
  assert.ok(seenPhases.has('settled'), 'Must include settled phase');

  assert.ok(seenImpacts.has('fret'), 'Must emit brass fret click impacts');
  assert.ok(
    seenImpacts.has('pocket_drop'),
    'Must emit pocket drop settlement impact'
  );

  assert.notEqual(state.settledPocketIndex, null);
  assert.equal(
    state.winningNumber,
    EUROPEAN_WHEEL_SEQUENCE[state.settledPocketIndex!]
  );

  // Step 1.5s more after settlement and confirm ball stays locked inside winning pocket
  for (let i = 0; i < 90; i++) {
    stepRoulettePhysics(state, dt);
  }
  const expectedWorldAngle = normalizeAngle(
    state.wheelAngle + getLocalPocketAngle(state.settledPocketIndex!)
  );
  const angularErr = Math.abs(
    shortestAngleDiff(expectedWorldAngle, state.ballAngle)
  );
  assert.ok(
    angularErr < 0.02,
    `Settled ball should stay locked to pocket center (err=${angularErr})`
  );
});

test('ball remains strictly inside outer track wall, above bowl surface, and below rim across all phases, powers, and seeds', () => {
  const powers = [0.15, 0.55, 1.0];
  for (let s = 1; s <= 12; s++) {
    const power = powers[s % powers.length];
    const state = launchSpin(createInitialPhysicsState(s), {
      seed: s * 7919 + 13,
      power,
    });
    let t = 0;
    while (state.phase !== 'settled' && t < 16) {
      stepRoulettePhysics(state, 1 / 60);
      assert.ok(
        state.ballRadius <= MAX_BALL_CENTER_RADIUS + 1e-6,
        `Ball escaped outer track wall at t=${t}, r=${state.ballRadius}`
      );
      assert.ok(
        state.ballRadius >= WHEEL_DIMENSIONS.POCKET_INNER_R,
        `Ball clipped inner cone at t=${t}, r=${state.ballRadius}`
      );
      const minSurfaceY =
        bowlSurfaceY(state.ballRadius) + WHEEL_DIMENSIONS.BALL_RADIUS;
      assert.ok(
        state.ballY >= minSurfaceY - 1e-6,
        `Ball dipped below bowl surface at t=${t}, y=${state.ballY} < ${minSurfaceY}`
      );
      assert.ok(
        state.ballY <=
          WHEEL_DIMENSIONS.RIM_TOP_Y - WHEEL_DIMENSIONS.BALL_RADIUS + 1e-6,
        `Ball floated above outer rim at t=${t}, y=${state.ballY}`
      );
      t += 1 / 60;
    }
    assert.equal(state.phase, 'settled');
  }
});

test('launch power scales initial angular speeds and rim orbit duration monotonically', () => {
  const weak = launchSpin(createInitialPhysicsState(100), {
    seed: 55555,
    power: 0.1,
  });
  const strong = launchSpin(createInitialPhysicsState(100), {
    seed: 55555,
    power: 1.0,
  });

  assert.ok(
    strong.wheelOmega > weak.wheelOmega * 1.5,
    `Strong wheelOmega (${strong.wheelOmega}) should substantially exceed weak (${weak.wheelOmega})`
  );
  assert.ok(
    Math.abs(strong.ballOmega) > Math.abs(weak.ballOmega) * 1.5,
    `Strong |ballOmega| (${Math.abs(strong.ballOmega)}) should substantially exceed weak (${Math.abs(weak.ballOmega)})`
  );

  const measureRimOrbitTime = (state: ReturnType<typeof launchSpin>) => {
    let t = 0;
    while (state.phase === 'rim_orbit' && t < 10) {
      stepRoulettePhysics(state, 1 / 60);
      t += 1 / 60;
    }
    return t;
  };

  const weakRimTime = measureRimOrbitTime(weak);
  const strongRimTime = measureRimOrbitTime(strong);
  assert.ok(
    strongRimTime > weakRimTime + 1.2,
    `Strong launch should orbit rim noticeably longer (strong=${strongRimTime}s vs weak=${weakRimTime}s)`
  );
});

test('multiple distinct seeds produce varied winning numbers and both quick drops and extended pocket rolls', () => {
  const outcomes = new Set<number>();
  const fretCounts: number[] = [];
  const stylesSeen = new Set<string>();

  for (let s = 1; s <= 24; s++) {
    const state = launchSpin(createInitialPhysicsState(s), {
      seed: s * 12997 + 41,
      power: 0.55,
    });
    stylesSeen.add(state.settleStyle);
    let t = 0;
    while (state.phase !== 'settled' && t < 16) {
      stepRoulettePhysics(state, 1 / 60);
      t += 1 / 60;
    }
    assert.equal(state.phase, 'settled');
    assert.notEqual(state.winningNumber, null);
    outcomes.add(state.winningNumber!);
    fretCounts.push(state.fretBounceCount);
  }

  assert.ok(
    outcomes.size >= 8,
    `Expected varied outcomes across 24 seeds, got ${outcomes.size}`
  );
  assert.ok(
    stylesSeen.has('quick') && stylesSeen.has('long'),
    `Expected both quick and long settle styles across seeds, saw: ${[...stylesSeen].join(', ')}`
  );
  const minFrets = Math.min(...fretCounts);
  const maxFrets = Math.max(...fretCounts);
  assert.ok(
    minFrets <= 8,
    `Expected some quick pocket drops (<=8 frets), got min=${minFrets}`
  );
  assert.ok(
    maxFrets >= 20,
    `Expected some extended pocket rolls (>=20 frets), got max=${maxFrets}`
  );
});
