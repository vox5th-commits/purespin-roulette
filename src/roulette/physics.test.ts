import test from 'node:test';
import assert from 'node:assert/strict';
import { EUROPEAN_WHEEL_SEQUENCE } from './constants';
import {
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
  while (getPhase() !== 'settled' && totalTime < 12) {
    const events = stepRoulettePhysics(state, dt);
    seenPhases.add(getPhase());
    for (const ev of events) {
      seenImpacts.add(ev.kind);
    }
    totalTime += dt;
  }

  assert.equal(getPhase(), 'settled', 'Ball must settle within 12 seconds');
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

test('multiple distinct seeds produce varied winning numbers and always settle cleanly', () => {
  const outcomes = new Set<number>();
  for (let s = 1; s <= 12; s++) {
    const state = launchSpin(createInitialPhysicsState(s), s * 7919 + 13);
    let t = 0;
    while (state.phase !== 'settled' && t < 12) {
      stepRoulettePhysics(state, 1 / 60);
      t += 1 / 60;
    }
    assert.equal(state.phase, 'settled');
    assert.notEqual(state.winningNumber, null);
    outcomes.add(state.winningNumber!);
  }
  assert.ok(
    outcomes.size >= 5,
    `Expected varied outcomes across seeds, got ${outcomes.size}`
  );
});
