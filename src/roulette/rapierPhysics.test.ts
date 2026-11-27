import test from 'node:test';
import assert from 'node:assert/strict';
import { EUROPEAN_WHEEL_SEQUENCE } from './constants';
import {
  MAX_BALL_CENTER_RADIUS,
  WHEEL_DIMENSIONS,
  bowlSurfaceY,
  getLocalPocketAngle,
  normalizeAngle,
  shortestAngleDiff,
  type PhysicsImpactKind,
  type SpinPhase,
} from './physics';
import { RapierRouletteSimulation } from './rapierPhysics';

test('Rapier 3D simulation traverses all phases, hits real deflectors & frets, respects bounds, and locks to winning pocket', async () => {
  const sim = await RapierRouletteSimulation.create(4242);
  try {
    sim.launchSpin({ seed: 98765, power: 0.65 });
    assert.equal(sim.state.phase, 'rim_orbit');
    assert.ok(sim.state.wheelOmega > 0);
    assert.ok(sim.state.ballOmega < 0);

    const seenPhases = new Set<SpinPhase>([sim.state.phase]);
    const seenImpacts = new Set<PhysicsImpactKind>();

    const dt = 1 / 60;
    let totalTime = 0;
    const getPhase = (): SpinPhase => sim.state.phase;
    while (getPhase() !== 'settled' && totalTime < 26) {
      const events = sim.step(dt);
      seenPhases.add(getPhase());
      for (const ev of events) {
        seenImpacts.add(ev.kind);
      }
      assert.ok(
        sim.state.ballRadius <= MAX_BALL_CENTER_RADIUS + 1e-4,
        `Ball escaped outer track wall at t=${totalTime.toFixed(2)}, r=${sim.state.ballRadius}`
      );
      assert.ok(
        sim.state.ballRadius >= 0.4,
        `Ball clipped into central turret at t=${totalTime.toFixed(2)}, r=${sim.state.ballRadius}`
      );
      assert.ok(
        sim.state.ballY <= WHEEL_DIMENSIONS.RIM_TOP_Y - WHEEL_DIMENSIONS.BALL_RADIUS + 1e-4,
        `Ball flew above outer rim at t=${totalTime.toFixed(2)}, y=${sim.state.ballY}`
      );
      totalTime += dt;
    }

    assert.equal(getPhase(), 'settled', `Did not settle in 26s (phase=${getPhase()}, r=${sim.state.ballRadius})`);
    assert.ok(totalTime >= 6.5, `Expected spin >= 6.5s for realistic pacing, got ${totalTime.toFixed(2)}s`);
    assert.ok(seenPhases.has('rim_orbit'), 'Should start in rim_orbit');
    assert.ok(seenPhases.has('gravity_drop'), 'Should transition to gravity_drop');
    assert.ok(seenPhases.has('deflector_chaos'), 'Should enter deflector_chaos');
    assert.ok(seenImpacts.has('fret'), 'Should collide with brass pocket frets');
    assert.ok(seenImpacts.has('pocket_drop'), 'Should emit pocket_drop on settle');

    assert.notEqual(sim.state.settledPocketIndex, null);
    assert.equal(
      sim.state.winningNumber,
      EUROPEAN_WHEEL_SEQUENCE[sim.state.settledPocketIndex!]
    );

    // Step 1.5s post-settlement to verify clean co-rotation inside winning pocket
    for (let i = 0; i < 90; i++) {
      sim.step(dt);
    }
    const expectedWorldAngle = normalizeAngle(
      sim.state.wheelAngle + getLocalPocketAngle(sim.state.settledPocketIndex!)
    );
    const err = Math.abs(shortestAngleDiff(expectedWorldAngle, sim.state.ballAngle));
    assert.ok(err < 0.02, `Settled ball co-rotation err=${err}`);
  } finally {
    sim.dispose();
  }
});

test('Rapier power scaling produces shorter weak spins and longer strong spins across seeds', async () => {
  const sim = await RapierRouletteSimulation.create(100);
  try {
    const measureRimOrbit = (power: number, seed: number) => {
      sim.launchSpin({ seed, power });
      let t = 0;
      while (sim.state.phase === 'rim_orbit' && t < 10) {
        sim.step(1 / 60);
        t += 1 / 60;
      }
      return t;
    };

    const weakRim = measureRimOrbit(0.12, 55555);
    const strongRim = measureRimOrbit(1.0, 55555);
    assert.ok(
      strongRim > weakRim + 1.0,
      `Strong rim orbit (${strongRim.toFixed(2)}s) must exceed weak (${weakRim.toFixed(2)}s)`
    );
  } finally {
    sim.dispose();
  }
});

test('Rapier multi-seed spins produce varied outcomes, deflector hits, fret bounces, and full bounds safety', async () => {
  const sim = await RapierRouletteSimulation.create(777);
  try {
    const outcomes = new Set<number>();
    const fretCounts: number[] = [];
    const durations: number[] = [];
    let maxPocketAirGap = 0;
    let totalDeflectors = 0;

    for (let s = 1; s <= 18; s++) {
      const power = [0.2, 0.55, 0.9][s % 3];
      sim.launchSpin({ seed: s * 104729 + 19, power });
      let t = 0;
      while (sim.state.phase !== 'settled' && t < 26) {
        sim.step(1 / 60);
        assert.ok(sim.state.ballRadius <= MAX_BALL_CENTER_RADIUS + 1e-4);
        assert.ok(sim.state.ballY >= bowlSurfaceY(sim.state.ballRadius) + WHEEL_DIMENSIONS.BALL_RADIUS - 0.025);
        assert.ok(sim.state.ballY <= WHEEL_DIMENSIONS.RIM_TOP_Y - WHEEL_DIMENSIONS.BALL_RADIUS + 1e-4);
        if (sim.state.phase === 'deflector_chaos' && sim.state.ballRadius <= WHEEL_DIMENSIONS.POCKET_OUTER_R + 0.1) {
          const gap = sim.state.ballY - (bowlSurfaceY(sim.state.ballRadius) + WHEEL_DIMENSIONS.BALL_RADIUS);
          if (gap > maxPocketAirGap) maxPocketAirGap = gap;
        }
        t += 1 / 60;
      }
      assert.equal(sim.state.phase, 'settled', `Seed ${s} failed to settle`);
      assert.notEqual(sim.state.winningNumber, null);
      outcomes.add(sim.state.winningNumber!);
      fretCounts.push(sim.state.fretBounceCount);
      durations.push(Number(t.toFixed(2)));
      totalDeflectors += sim.state.deflectorHitCount;
    }

    const minFret = Math.min(...fretCounts);
    const maxFret = Math.max(...fretCounts);
    const avgDuration = durations.reduce((a, b) => a + b, 0) / durations.length;
    console.log('RAPIER_STATS:', {
      uniqueNumbers: outcomes.size,
      totalDeflectors,
      minFret,
      maxFret,
      avgDuration: Number(avgDuration.toFixed(2)),
      maxPocketAirGap: Number(maxPocketAirGap.toFixed(3)),
      durations,
      fretCounts,
    });

    assert.ok(outcomes.size >= 6, `Expected varied outcomes, got ${outcomes.size}`);
    assert.ok(totalDeflectors >= 4, `Expected real diamond deflector collisions, got ${totalDeflectors}`);
    assert.ok(maxFret >= 6, `Expected multi-fret pocket rolling, got max=${maxFret}`);
    assert.ok(avgDuration >= 7.5, `Expected realistic spin duration, got ${avgDuration.toFixed(2)}s`);
  } finally {
    sim.dispose();
  }
});
