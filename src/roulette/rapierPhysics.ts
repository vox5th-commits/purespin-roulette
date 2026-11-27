import RAPIER from '@dimforge/rapier3d-compat';
import { EUROPEAN_WHEEL_SEQUENCE, POCKET_ARC, POCKET_COUNT } from './constants.ts';
import {
  MAX_BALL_CENTER_RADIUS,
  WHEEL_DIMENSIONS,
  bowlSurfaceY,
  getLocalPocketAngle,
  normalizeAngle,
  pocketIndexFromAngles,
  shortestAngleDiff,
  type LaunchSpinOptions,
  type PhysicsImpactEvent,
  type RoulettePhysicsState,
  type SettleStyle,
} from './physics.ts';

type ColliderTag = 'track_wall' | 'bowl_apron' | 'deflector' | 'number_ring' | 'pocket_bed' | 'fret' | 'cone';

let rapierInitPromise: Promise<typeof RAPIER> | null = null;

export function initRapier(): Promise<typeof RAPIER> {
  if (!rapierInitPromise) {
    rapierInitPromise = RAPIER.init().then(() => RAPIER);
  }
  return rapierInitPromise;
}

/**
 * Builds a seamless 360-degree closed Lathe trimesh (no UV seam at theta=0)
 * for Rapier with `FIX_INTERNAL_EDGES` smooth normal interpolation.
 */
function buildLatheTrimesh(
  profile: Array<[number, number]>,
  segments: number
): { vertices: Float32Array; indices: Uint32Array } {
  const ringLen = profile.length;
  const vertices = new Float32Array(segments * ringLen * 3);
  const indicesList: number[] = [];

  for (let i = 0; i < segments; i++) {
    const theta = (i / segments) * Math.PI * 2;
    const s = Math.sin(theta);
    const c = Math.cos(theta);
    for (let j = 0; j < ringLen; j++) {
      const [r, y] = profile[j];
      const idx = (i * ringLen + j) * 3;
      vertices[idx] = r * s;
      vertices[idx + 1] = y;
      vertices[idx + 2] = r * c;
    }
  }

  for (let i = 0; i < segments; i++) {
    const nextI = (i + 1) % segments;
    for (let j = 0; j < ringLen - 1; j++) {
      const a = i * ringLen + j;
      const b = nextI * ringLen + j;
      const c = i * ringLen + (j + 1);
      const d = nextI * ringLen + (j + 1);
      // Outward/upward (+Y, ball-facing) normals as profile moves radially inward
      indicesList.push(a, b, c);
      indicesList.push(b, d, c);
    }
  }

  return {
    vertices,
    indices: new Uint32Array(indicesList),
  };
}

function nextRand(state: RoulettePhysicsState): number {
  let x = state.rngState >>> 0;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  state.rngState = x >>> 0 || 1;
  return (state.rngState >>> 0) / 4294967296;
}

const FIXED_SUBSTEP_DT = 1 / 180;
// Scale gravity to our 9.1-unit wheel (~0.1m per unit) so centrifugal release and diamond bounces match real casino cadence
const RAPIER_GRAVITY_Y = -68.0;

export interface RapierSimulationState extends RoulettePhysicsState {
  ballQuaternion: [number, number, number, number];
  deflectorHitCount: number;
}

/**
 * Full 3D Rigid-Body Roulette Physics Engine powered by Rapier3D (WASM).
 * Models:
 *  - Fixed mahogany outer track wall + containment lip overhang (prevents rim escape)
 *  - Fixed sloped mahogany apron + 8 alternating diamond deflectors (angled convex/cuboid colliders)
 *  - Kinematic rotating inner rotor with sloped number ring, pocket trough, central cone, and 37 brass pocket frets
 *  - Dynamic ivory ball with Continuous Collision Detection (CCD), real 3D spin, and collision-event audio triggers
 */
export class RapierRouletteSimulation {
  private readonly rapier: typeof RAPIER;
  private readonly world: RAPIER.World;
  private readonly eventQueue: RAPIER.EventQueue;
  private readonly rotorBody: RAPIER.RigidBody;
  private readonly ballBody: RAPIER.RigidBody;
  private readonly ballCollider: RAPIER.Collider;
  private readonly colliderTags = new Map<number, ColliderTag>();

  public state: RapierSimulationState;

  private accumulator = 0;
  private settleHoldTimer = 0;
  private settledMicroTimer = 0;
  private settledMicroAmp = 0.6;
  private settledAngleOffset = 0;
  private settledRadiusTarget: number = WHEEL_DIMENSIONS.POCKET_CENTER_R;
  private lastFretSoundElapsed = -1;
  private lastDeflectorSoundElapsed = -1;
  private wasTouchingPocket = false;
  private disposed = false;

  private constructor(rapier: typeof RAPIER, seed = 1337) {
    this.rapier = rapier;
    this.world = new rapier.World({ x: 0, y: RAPIER_GRAVITY_Y, z: 0 });
    this.world.timestep = FIXED_SUBSTEP_DT;
    this.world.lengthUnit = 0.25;
    this.world.numSolverIterations = 8;
    this.world.numInternalPgsIterations = 2;
    this.world.maxCcdSubsteps = 2;

    this.eventQueue = new rapier.EventQueue(true);

    // --- 1. Fixed Outer Bowl & Containment Hood ---
    const fixedBowlBody = this.world.createRigidBody(
      rapier.RigidBodyDesc.fixed()
    );

    // 1a. Lathe-smooth banked mahogany ball-track shelf leading down to sloped apron.
    // The vertical outer rim wall is enforced analytically at MAX_BALL_CENTER_RADIUS (zero polygon-facet chatter).
    const trackWallProfile: Array<[number, number]> = [
      [4.06, 1.032], // Gentle inward bank (~20 deg) so high-speed ball hugs outer rim smoothly until centrifugal release
      [WHEEL_DIMENSIONS.TRACK_RADIUS, bowlSurfaceY(WHEEL_DIMENSIONS.TRACK_RADIUS)],
      [WHEEL_DIMENSIONS.APRON_OUTER_R, bowlSurfaceY(WHEEL_DIMENSIONS.APRON_OUTER_R)],
    ];
    const trackMesh = buildLatheTrimesh(trackWallProfile, 256);
    const trackColliderDesc = rapier.ColliderDesc.trimesh(
      trackMesh.vertices,
      trackMesh.indices,
      rapier.TriMeshFlags.FIX_INTERNAL_EDGES
    )
      .setFriction(0.01)
      .setFrictionCombineRule(rapier.CoefficientCombineRule.Min)
      .setRestitution(0.0)
      .setRestitutionCombineRule(rapier.CoefficientCombineRule.Min);
    const trackCol = this.world.createCollider(trackColliderDesc, fixedBowlBody);
    this.colliderTags.set(trackCol.handle, 'track_wall');

    // 1b. Sloped mahogany apron where diamond deflectors sit
    const apronProfile: Array<[number, number]> = [
      [WHEEL_DIMENSIONS.APRON_OUTER_R, bowlSurfaceY(WHEEL_DIMENSIONS.APRON_OUTER_R)],
      [3.52, bowlSurfaceY(3.52)],
      [3.30, bowlSurfaceY(3.30)],
      [3.05, bowlSurfaceY(3.05)],
      [WHEEL_DIMENSIONS.APRON_INNER_R, bowlSurfaceY(WHEEL_DIMENSIONS.APRON_INNER_R)],
      [2.84, 0.42],
    ];
    const apronMesh = buildLatheTrimesh(apronProfile, 128);
    const apronDesc = rapier.ColliderDesc.trimesh(
      apronMesh.vertices,
      apronMesh.indices,
      rapier.TriMeshFlags.FIX_INTERNAL_EDGES
    )
      .setFriction(0.11)
      .setRestitution(0.42);
    const apronCol = this.world.createCollider(apronDesc, fixedBowlBody);
    this.colliderTags.set(apronCol.handle, 'bowl_apron');

    // 1c. 8 Alternating Metallic Diamond Deflectors on Sloped Apron
    const apronSlopeAngle = Math.atan2(
      bowlSurfaceY(WHEEL_DIMENSIONS.APRON_OUTER_R) -
        bowlSurfaceY(WHEEL_DIMENSIONS.APRON_INNER_R),
      WHEEL_DIMENSIONS.APRON_OUTER_R - WHEEL_DIMENSIONS.APRON_INNER_R
    );

    for (let i = 0; i < WHEEL_DIMENSIONS.DEFLECTOR_COUNT; i++) {
      const angle = (i / WHEEL_DIMENSIONS.DEFLECTOR_COUNT) * Math.PI * 2;
      const r = WHEEL_DIMENSIONS.DEFLECTOR_R;
      const cx = Math.sin(angle) * r;
      const cy = bowlSurfaceY(r) + 0.042;
      const cz = Math.cos(angle) * r;

      // Match wheelBuilder.ts orientation & exact beveled diamond dimensions (±0.19 x ±0.085 + bevel)
      const qYaw = {
        x: 0,
        y: Math.sin(angle / 2),
        z: 0,
        w: Math.cos(angle / 2),
      };
      const tilt = Math.PI / 2 - apronSlopeAngle;
      const qTilt = {
        x: Math.sin(tilt / 2),
        y: 0,
        z: 0,
        w: Math.cos(tilt / 2),
      };
      const isRadial = i % 2 === 1;
      const halfY = isRadial ? 0.092 : 0.19;
      const halfX = isRadial ? 0.19 : 0.092;

      // Multiply quaternions qYaw * qTilt
      const q = {
        w: qYaw.w * qTilt.w - qYaw.x * qTilt.x - qYaw.y * qTilt.y - qYaw.z * qTilt.z,
        x: qYaw.w * qTilt.x + qYaw.x * qTilt.w + qYaw.y * qTilt.z - qYaw.z * qTilt.y,
        y: qYaw.w * qTilt.y - qYaw.x * qTilt.z + qYaw.y * qTilt.w + qYaw.z * qTilt.x,
        z: qYaw.w * qTilt.z + qYaw.x * qTilt.y - qYaw.y * qTilt.x + qYaw.z * qTilt.w,
      };

      const diamondDesc = rapier.ColliderDesc.roundCuboid(
        halfX,
        halfY,
        0.045,
        0.015
      )
        .setTranslation(cx, cy, cz)
        .setRotation(q)
        .setRestitution(0.78)
        .setRestitutionCombineRule(rapier.CoefficientCombineRule.Max)
        .setFriction(0.06);
      const col = this.world.createCollider(diamondDesc, fixedBowlBody);
      this.colliderTags.set(col.handle, 'deflector');
    }

    // --- 2. Kinematic Rotating Inner Rotor (Number Ring + Pockets + 37 Brass Frets + Cone) ---
    this.rotorBody = this.world.createRigidBody(
      rapier.RigidBodyDesc.kinematicPositionBased()
    );

    // 2a. Sloped European Number Ring
    const numberRingProfile: Array<[number, number]> = [
      [WHEEL_DIMENSIONS.NUMBER_RING_OUTER_R + 0.02, 0.56],
      [WHEEL_DIMENSIONS.POCKET_OUTER_R, 0.34],
    ];
    const numMesh = buildLatheTrimesh(numberRingProfile, 111);
    const numDesc = rapier.ColliderDesc.trimesh(
      numMesh.vertices,
      numMesh.indices,
      rapier.TriMeshFlags.FIX_INTERNAL_EDGES
    )
      .setFriction(0.14)
      .setRestitution(0.42);
    const numCol = this.world.createCollider(numDesc, this.rotorBody);
    this.colliderTags.set(numCol.handle, 'number_ring');

    // 2b. Pocket Bed Trough (subtle dish at POCKET_CENTER_R = 1.88 matching visual pocket slope 0.245 -> 0.265)
    const pocketProfile: Array<[number, number]> = [
      [WHEEL_DIMENSIONS.POCKET_OUTER_R, 0.34],
      [WHEEL_DIMENSIONS.POCKET_OUTER_R - 0.04, 0.265],
      [WHEEL_DIMENSIONS.POCKET_CENTER_R, WHEEL_DIMENSIONS.POCKET_Y],
      [WHEEL_DIMENSIONS.POCKET_INNER_R + 0.04, 0.248],
      [WHEEL_DIMENSIONS.POCKET_INNER_R, 0.31],
    ];
    const pocketMesh = buildLatheTrimesh(pocketProfile, 111);
    const pocketDesc = rapier.ColliderDesc.trimesh(
      pocketMesh.vertices,
      pocketMesh.indices,
      rapier.TriMeshFlags.FIX_INTERNAL_EDGES
    )
      .setFriction(0.32)
      .setRestitution(0.38);
    const pocketCol = this.world.createCollider(pocketDesc, this.rotorBody);
    this.colliderTags.set(pocketCol.handle, 'pocket_bed');

    // 2c. 37 Beveled Brass Pocket Divider Frets attached to Kinematic Rotor (40% exposed height: 0.0416 above pocket floor)
    const fretLength =
      WHEEL_DIMENSIONS.POCKET_OUTER_R - WHEEL_DIMENSIONS.POCKET_INNER_R + 0.03;
    const fretMidR =
      (WHEEL_DIMENSIONS.POCKET_OUTER_R + WHEEL_DIMENSIONS.POCKET_INNER_R) * 0.5;
    const fretSlope = -Math.atan2(
      0.265 - 0.245,
      WHEEL_DIMENSIONS.POCKET_OUTER_R - WHEEL_DIMENSIONS.POCKET_INNER_R
    );
    const qSlope = {
      x: Math.sin(fretSlope / 2),
      y: 0,
      z: 0,
      w: Math.cos(fretSlope / 2),
    };
    for (let i = 0; i < POCKET_COUNT; i++) {
      const boundaryAngle = -(i + 0.5) * POCKET_ARC;
      const fx = Math.sin(boundaryAngle) * fretMidR;
      const fz = Math.cos(boundaryAngle) * fretMidR;
      const qYaw = {
        x: 0,
        y: Math.sin(boundaryAngle / 2),
        z: 0,
        w: Math.cos(boundaryAngle / 2),
      };
      const q = {
        w: qYaw.w * qSlope.w - qYaw.x * qSlope.x - qYaw.y * qSlope.y - qYaw.z * qSlope.z,
        x: qYaw.w * qSlope.x + qYaw.x * qSlope.w + qYaw.y * qSlope.z - qYaw.z * qSlope.y,
        y: qYaw.w * qSlope.y - qYaw.x * qSlope.z + qYaw.y * qSlope.w + qYaw.z * qSlope.x,
        z: qYaw.w * qSlope.z + qYaw.x * qSlope.y - qYaw.y * qSlope.x + qYaw.z * qSlope.w,
      };
      // Exposed top sits at 0.2698 + 0.0268 = 0.2966 (exact 40% = 0.0416 above 0.255 floor); lower body seats flush in bed
      const fretDesc = rapier.ColliderDesc.roundCuboid(
        0.012,
        0.0228,
        fretLength * 0.48,
        0.004
      )
        .setTranslation(fx, 0.2698, fz)
        .setRotation(q)
        .setRestitution(0.56)
        .setFriction(0.22);
      const fretCol = this.world.createCollider(fretDesc, this.rotorBody);
      this.colliderTags.set(fretCol.handle, 'fret');
    }

    // 2d. Central Mahogany Cone (keeps ball bouncing outward into pockets instead of clipping center)
    const coneProfile: Array<[number, number]> = [
      [1.56, 0.24],
      [1.48, 0.36],
      [1.05, 0.54],
      [0.56, 0.72],
      [0.42, 0.76],
      [0.0, 0.76],
    ];
    const coneMesh = buildLatheTrimesh(coneProfile, 64);
    const coneDesc = rapier.ColliderDesc.trimesh(
      coneMesh.vertices,
      coneMesh.indices,
      rapier.TriMeshFlags.FIX_INTERNAL_EDGES
    )
      .setFriction(0.14)
      .setRestitution(0.48);
    const coneCol = this.world.createCollider(coneDesc, this.rotorBody);
    this.colliderTags.set(coneCol.handle, 'cone');

    // --- 3. Dynamic Ivory Ball (with CCD) ---
    const defaultPocketIdx = 0;
    const initBallAngle = getLocalPocketAngle(defaultPocketIdx);
    const initR = WHEEL_DIMENSIONS.POCKET_CENTER_R;
    const initY = bowlSurfaceY(initR) + WHEEL_DIMENSIONS.BALL_RADIUS;

    this.ballBody = this.world.createRigidBody(
      rapier.RigidBodyDesc.kinematicPositionBased()
        .setTranslation(
          Math.sin(initBallAngle) * initR,
          initY,
          Math.cos(initBallAngle) * initR
        )
        .setCcdEnabled(true)
        .setLinearDamping(0.05)
        .setAngularDamping(0.08)
    );

    const ballColDesc = rapier.ColliderDesc.ball(WHEEL_DIMENSIONS.BALL_RADIUS)
      .setDensity(1.8)
      .setRestitution(0.54)
      .setRestitutionCombineRule(rapier.CoefficientCombineRule.Average)
      .setFriction(0.16)
      .setActiveEvents(rapier.ActiveEvents.COLLISION_EVENTS);
    this.ballCollider = this.world.createCollider(ballColDesc, this.ballBody);

    this.state = {
      phase: 'idle',
      wheelAngle: 0,
      wheelOmega: 0.42,
      ballAngle: initBallAngle,
      ballOmega: 0.42,
      ballRadius: initR,
      ballVr: 0,
      ballY: initY,
      ballVy: 0,
      spinElapsed: 0,
      chaosElapsed: 0,
      launchPower: 0.55,
      settleStyle: 'medium',
      targetMinFrets: 12,
      rngState: seed >>> 0 || 1,
      lastCrossedPocket: defaultPocketIdx,
      deflectorCooldown: 0,
      fretBounceCount: 0,
      settledPocketIndex: defaultPocketIdx,
      winningNumber: EUROPEAN_WHEEL_SEQUENCE[defaultPocketIdx],
      isTouchingSurface: true,
      surfaceSpeed: 0,
      ballQuaternion: [0, 0, 0, 1],
      deflectorHitCount: 0,
    };
  }

  public static async create(seed = 1337): Promise<RapierRouletteSimulation> {
    const rapier = await initRapier();
    return new RapierRouletteSimulation(rapier, seed);
  }

  public launchSpin(
    seedOrOptions?: number | LaunchSpinOptions
  ): RapierSimulationState {
    if (this.disposed) return this.state;

    const seed =
      typeof seedOrOptions === 'number' ? seedOrOptions : seedOrOptions?.seed;
    const rawPower =
      typeof seedOrOptions === 'object' && seedOrOptions !== null
        ? (seedOrOptions.power ?? 0.55)
        : 0.55;
    const startWheelAngle =
      typeof seedOrOptions === 'object' &&
      seedOrOptions !== null &&
      typeof seedOrOptions.startWheelAngle === 'number'
        ? normalizeAngle(seedOrOptions.startWheelAngle)
        : this.state.wheelAngle;
    const power = Math.min(1.0, Math.max(0.1, rawPower));

    this.state.wheelAngle = startWheelAngle;
    const rotorQ = {
      x: 0,
      y: Math.sin(startWheelAngle / 2),
      z: 0,
      w: Math.cos(startWheelAngle / 2),
    };
    this.rotorBody.setRotation(rotorQ, true);
    this.rotorBody.setNextKinematicRotation(rotorQ);

    this.state.rngState =
      seed !== undefined
        ? (seed >>> 0) || 1
        : ((Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0) || 1;

    const r1 = nextRand(this.state);
    const r2 = nextRand(this.state);
    const r3 = nextRand(this.state);
    const rStyle = nextRand(this.state);

    let settleStyle: SettleStyle = 'medium';
    if (rStyle < 0.25) settleStyle = 'quick';
    else if (rStyle < 0.65) settleStyle = 'medium';
    else settleStyle = 'long';

    // Power scales both wheel speed and ball launch speed cleanly above centrifugal drop threshold
    const wheelOmega = 1.15 + power * 1.65 + r1 * 0.25;
    const ballOmega = -(4.6 + power * 5.8 + r3 * 0.45);
    const ballAngle = normalizeAngle(r2 * Math.PI * 2);
    const r = MAX_BALL_CENTER_RADIUS; // Seated smoothly against lathe-smooth outer rim wall (3.935)
    const shelfFloorY =
      bowlSurfaceY(WHEEL_DIMENSIONS.TRACK_RADIUS) +
      ((r - WHEEL_DIMENSIONS.TRACK_RADIUS) / (4.06 - WHEEL_DIMENSIONS.TRACK_RADIUS)) *
        (1.032 - bowlSurfaceY(WHEEL_DIMENSIONS.TRACK_RADIUS));
    const y = shelfFloorY + WHEEL_DIMENSIONS.BALL_RADIUS;

    // Tangential unit vector for increasing angle theta (x = r*sin(theta), z = r*cos(theta))
    // dx/dtheta = r*cos(theta), dz/dtheta = -r*sin(theta)
    const tx = Math.cos(ballAngle);
    const tz = -Math.sin(ballAngle);
    const vt = ballOmega * r; // Negative -> clockwise

    // Realistic rolling spin around local radial vector (-sin(theta), 0, -cos(theta))
    const rollSpeed = vt / WHEEL_DIMENSIONS.BALL_RADIUS;
    const wx = -Math.sin(ballAngle) * rollSpeed;
    const wz = -Math.cos(ballAngle) * rollSpeed;

    // Subtle per-spin ball bounce liveliness adds organic variety on top of real Rapier geometry
    const spinRestitution =
      settleStyle === 'quick'
        ? 0.36 + nextRand(this.state) * 0.06
        : settleStyle === 'long'
          ? 0.60 + nextRand(this.state) * 0.06
          : 0.50 + nextRand(this.state) * 0.06;
    this.ballCollider.setRestitution(spinRestitution);
    this.ballCollider.setFriction(
      settleStyle === 'quick' ? 0.24 : settleStyle === 'long' ? 0.10 : 0.16
    );

    // Switch ball to Dynamic with full CCD and launch tangentially on outer track
    this.ballBody.setBodyType(this.rapier.RigidBodyType.Dynamic, true);
    this.ballBody.setTranslation(
      { x: Math.sin(ballAngle) * r, y, z: Math.cos(ballAngle) * r },
      true
    );
    this.ballBody.setLinvel({ x: tx * vt, y: 0, z: tz * vt }, true);
    this.ballBody.setAngvel({ x: wx, y: 0, z: wz }, true);
    this.ballBody.resetForces(true);
    this.ballBody.resetTorques(true);

    this.accumulator = 0;
    this.settleHoldTimer = 0;
    this.settledMicroTimer = 0;
    this.settledMicroAmp = 0.6;
    this.settledAngleOffset = 0;
    this.settledRadiusTarget = WHEEL_DIMENSIONS.POCKET_CENTER_R;
    this.lastFretSoundElapsed = -1;
    this.lastDeflectorSoundElapsed = -1;
    this.wasTouchingPocket = false;
    this.eventQueue.clear();

    this.state.phase = 'rim_orbit';
    this.state.launchPower = power;
    this.state.settleStyle = settleStyle;
    this.state.wheelOmega = wheelOmega;
    this.state.ballAngle = ballAngle;
    this.state.ballOmega = ballOmega;
    this.state.ballRadius = r;
    this.state.ballVr = 0;
    this.state.ballY = y;
    this.state.ballVy = 0;
    this.state.spinElapsed = 0;
    this.state.chaosElapsed = 0;
    this.state.lastCrossedPocket = pocketIndexFromAngles(
      ballAngle,
      this.state.wheelAngle
    );
    this.state.deflectorCooldown = 0;
    this.state.fretBounceCount = 0;
    this.state.deflectorHitCount = 0;
    this.state.settledPocketIndex = null;
    this.state.winningNumber = null;
    this.state.isTouchingSurface = true;
    this.state.surfaceSpeed = Math.abs(vt);

    return this.state;
  }

  public step(rawDt: number): PhysicsImpactEvent[] {
    if (this.disposed) return [];
    const clampedDt = Math.min(Math.max(rawDt, 0), 0.35);
    if (clampedDt === 0) return [];

    const impacts: PhysicsImpactEvent[] = [];
    this.accumulator += clampedDt;

    // Limit max substeps per render call for responsive software-WebGL pacing
    let steps = 0;
    const maxSubsteps = Math.ceil(0.35 / FIXED_SUBSTEP_DT) + 2;
    while (this.accumulator >= FIXED_SUBSTEP_DT && steps < maxSubsteps) {
      this.stepSingleSubstep(FIXED_SUBSTEP_DT, impacts);
      this.accumulator -= FIXED_SUBSTEP_DT;
      steps++;
    }

    return impacts;
  }

  private stepSingleSubstep(dt: number, impacts: PhysicsImpactEvent[]): void {
    const st = this.state;

    if (st.phase === 'idle') {
      st.wheelOmega += (0.42 - st.wheelOmega) * Math.min(1, dt * 1.5);
      st.wheelAngle = normalizeAngle(st.wheelAngle + st.wheelOmega * dt);
      this.rotorBody.setNextKinematicRotation({
        x: 0,
        y: Math.sin(st.wheelAngle / 2),
        z: 0,
        w: Math.cos(st.wheelAngle / 2),
      });

      if (st.settledPocketIndex !== null) {
        st.ballAngle = normalizeAngle(
          st.wheelAngle + getLocalPocketAngle(st.settledPocketIndex)
        );
        st.ballOmega = st.wheelOmega;
        st.ballRadius = WHEEL_DIMENSIONS.POCKET_CENTER_R;
        st.ballY = bowlSurfaceY(st.ballRadius) + WHEEL_DIMENSIONS.BALL_RADIUS;
        this.ballBody.setNextKinematicTranslation({
          x: Math.sin(st.ballAngle) * st.ballRadius,
          y: st.ballY,
          z: Math.cos(st.ballAngle) * st.ballRadius,
        });
      }

      this.world.step(this.eventQueue);
      this.eventQueue.clear();
      st.surfaceSpeed = 0;
      st.isTouchingSurface = true;
      return;
    }

    st.spinElapsed += dt;

    // Bearing drag on kinematic rotor
    const targetMinRotor = st.phase === 'settled' ? 0.55 : 0.92;
    const rotorDrag = st.phase === 'settled' ? 0.24 : 0.075;
    st.wheelOmega = Math.max(
      targetMinRotor,
      st.wheelOmega * Math.exp(-rotorDrag * dt)
    );
    st.wheelAngle = normalizeAngle(st.wheelAngle + st.wheelOmega * dt);
    this.rotorBody.setNextKinematicRotation({
      x: 0,
      y: Math.sin(st.wheelAngle / 2),
      z: 0,
      w: Math.cos(st.wheelAngle / 2),
    });

    if (st.phase === 'settled' && st.settledPocketIndex !== null) {
      // Carry ball with rotating pocket, resting at its natural off-center spot with decaying micro-rattle
      this.settledMicroTimer += dt;
      const tMicro = this.settledMicroTimer;
      const microDecay =
        tMicro < 0.52 ? Math.exp(-tMicro * 7.8) * (1 - tMicro / 0.52) : 0;
      const tangentChatter =
        0.0085 * this.settledMicroAmp * microDecay * Math.sin(tMicro * 42);
      const radialChatter =
        0.015 * this.settledMicroAmp * microDecay * Math.cos(tMicro * 31);
      const hopY =
        0.016 * this.settledMicroAmp * microDecay * Math.abs(Math.sin(tMicro * 26));

      const carriedAngle = normalizeAngle(st.ballAngle + st.wheelOmega * dt);
      const targetAngle = normalizeAngle(
        st.wheelAngle +
          getLocalPocketAngle(st.settledPocketIndex) +
          this.settledAngleOffset +
          tangentChatter
      );
      const diff = shortestAngleDiff(targetAngle, carriedAngle);
      st.ballAngle = normalizeAngle(
        carriedAngle + diff * Math.min(1, dt * 16)
      );
      st.ballOmega = st.wheelOmega;
      const targetR = this.settledRadiusTarget + radialChatter;
      st.ballRadius += (targetR - st.ballRadius) * Math.min(1, dt * 14);
      st.ballY =
        bowlSurfaceY(st.ballRadius) + WHEEL_DIMENSIONS.BALL_RADIUS + hopY;

      // Subtle decaying rock on quaternion during final micro-rattle
      if (microDecay > 0.01) {
        const rockAngle =
          (tangentChatter * st.ballRadius) / WHEEL_DIMENSIONS.BALL_RADIUS;
        const half = rockAngle * 0.5;
        const [qx, qy, qz, qw] = st.ballQuaternion;
        const rx = -Math.sin(st.ballAngle) * Math.sin(half);
        const rz = -Math.cos(st.ballAngle) * Math.sin(half);
        const rw = Math.cos(half);
        // Multiply tiny rocking delta qDelta * q
        const nx = rw * qx + rx * qw - rz * qy;
        const ny = rw * qy + rx * qz + rz * qx;
        const nz = rw * qz - rx * qy + rz * qw;
        const nw = rw * qw - rx * qx - rz * qz;
        const norm = Math.hypot(nx, ny, nz, nw) || 1;
        st.ballQuaternion = [nx / norm, ny / norm, nz / norm, nw / norm];
      }

      this.ballBody.setNextKinematicTranslation({
        x: Math.sin(st.ballAngle) * st.ballRadius,
        y: st.ballY,
        z: Math.cos(st.ballAngle) * st.ballRadius,
      });

      this.world.step(this.eventQueue);
      this.eventQueue.clear();
      st.surfaceSpeed = 0;
      st.isTouchingSurface = hopY < 0.002;
      return;
    }

    // --- Active Dynamic Physics Step ---
    const preVel = this.ballBody.linvel();
    const preSpeed = Math.hypot(preVel.x, preVel.y, preVel.z);

    // Apply realistic aerodynamic & rolling friction along outer track
    if (st.phase === 'rim_orbit' || st.ballRadius >= WHEEL_DIMENSIONS.APRON_OUTER_R - 0.04) {
      const dragRate = 0.095;
      const damp = Math.exp(-dragRate * dt);
      const newSpeed = Math.max(0, preSpeed * damp - 0.24 * dt);
      const scale = preSpeed > 1e-4 ? newSpeed / preSpeed : 1;
      this.ballBody.setLinvel(
        { x: preVel.x * scale, y: preVel.y, z: preVel.z * scale },
        true
      );
    } else if (st.phase === 'deflector_chaos') {
      st.chaosElapsed += dt;
      // Subtle extra pocket-rim spin retention depending on per-spin profile
      if (
        st.settleStyle === 'long' &&
        st.chaosElapsed < 2.8 &&
        st.fretBounceCount < 16 &&
        st.ballRadius > WHEEL_DIMENSIONS.POCKET_INNER_R + 0.1
      ) {
        const curPos = this.ballBody.translation();
        const rNow = Math.hypot(curPos.x, curPos.z);
        if (rNow > 1.82 && rNow < 2.52) {
          const ang = Math.atan2(curPos.x, curPos.z);
          const tx = Math.cos(ang);
          const tz = -Math.sin(ang);
          const vt = preVel.x * tx + preVel.z * tz;
          const relVt = vt - st.wheelOmega * rNow;
          if (Math.abs(relVt) > 1.0 && Math.abs(relVt) < 6.8) {
            const boost = 1.15 * dt * Math.sign(relVt);
            this.ballBody.setLinvel(
              {
                x: preVel.x + tx * boost,
                y: preVel.y,
                z: preVel.z + tz * boost,
              },
              true
            );
          }
        }
      }
    }

    // Advance Rapier 3D world
    this.world.step(this.eventQueue);

    // Read updated ball kinematics from Rapier
    let pos = this.ballBody.translation();
    let vel = this.ballBody.linvel();
    const rot = this.ballBody.rotation();

    let r = Math.hypot(pos.x, pos.z);
    let angle = normalizeAngle(Math.atan2(pos.x, pos.z));

    // Lathe-smooth cylindrical outer wall containment (prevents polygon-chord bounces & rim escape)
    let clamped = false;
    if (r > MAX_BALL_CENTER_RADIUS) {
      const nx = pos.x / (r || 1);
      const nz = pos.z / (r || 1);
      r = MAX_BALL_CENTER_RADIUS;
      pos = { x: nx * r, y: pos.y, z: nz * r };
      const vrOut = vel.x * nx + vel.z * nz;
      if (vrOut > 0) {
        vel = { x: vel.x - nx * vrOut, y: vel.y, z: vel.z - nz * vrOut };
      }
      clamped = true;
    }

    const minY = bowlSurfaceY(r) + WHEEL_DIMENSIONS.BALL_RADIUS - 0.004;
    const maxY = WHEEL_DIMENSIONS.RIM_TOP_Y - WHEEL_DIMENSIONS.BALL_RADIUS;
    if (pos.y < minY) {
      pos = { ...pos, y: minY };
      if (vel.y < 0) vel = { ...vel, y: -vel.y * 0.2 };
      clamped = true;
    } else if (pos.y > maxY) {
      pos = { ...pos, y: maxY };
      if (vel.y > 0) vel = { ...vel, y: 0 };
      clamped = true;
    }

    if (clamped) {
      this.ballBody.setTranslation(pos, true);
      this.ballBody.setLinvel(vel, true);
    }

    const tx = Math.cos(angle);
    const tz = -Math.sin(angle);
    const rx = Math.sin(angle);
    const rz = Math.cos(angle);
    const vt = vel.x * tx + vel.z * tz;
    const vr = vel.x * rx + vel.z * rz;
    const ballOmega = r > 0.1 ? vt / r : 0;

    st.ballRadius = r;
    st.ballAngle = angle;
    st.ballY = pos.y;
    st.ballOmega = ballOmega;
    st.ballVr = vr;
    st.ballVy = vel.y;
    st.ballQuaternion = [rot.x, rot.y, rot.z, rot.w];

    // Drain Rapier collision events to detect real diamond deflector & brass fret impacts
    let hitDeflector = false;
    let hitFret = false;
    let touchingFloor = false;
    let touchingPocket = false;

    this.eventQueue.drainCollisionEvents((h1, h2, started) => {
      if (!started) return;
      const otherHandle =
        h1 === this.ballCollider.handle
          ? h2
          : h2 === this.ballCollider.handle
            ? h1
            : null;
      if (otherHandle === null) return;
      const tag = this.colliderTags.get(otherHandle);
      if (!tag) return;

      if (tag === 'deflector') {
        hitDeflector = true;
      } else if (tag === 'fret') {
        hitFret = true;
      } else if (tag === 'pocket_bed') {
        touchingPocket = true;
      }
    });

    // Check continuous surface contact via Rapier contact pairs
    this.world.contactPairsWith(this.ballCollider, (other) => {
      const tag = this.colliderTags.get(other.handle);
      if (
        tag === 'track_wall' ||
        tag === 'bowl_apron' ||
        tag === 'number_ring' ||
        tag === 'pocket_bed'
      ) {
        touchingFloor = true;
      }
      if (tag === 'pocket_bed') {
        touchingPocket = true;
      }
    });

    const relVt = vt - st.wheelOmega * r;
    const relSpeed = Math.hypot(relVt, vr);
    st.isTouchingSurface = touchingFloor || pos.y <= minY + 0.02;
    st.surfaceSpeed = st.isTouchingSurface
      ? st.phase === 'rim_orbit' || st.phase === 'gravity_drop'
        ? Math.hypot(vt, vr)
        : relSpeed
      : 0;

    if (hitDeflector && st.spinElapsed - this.lastDeflectorSoundElapsed > 0.08) {
      this.lastDeflectorSoundElapsed = st.spinElapsed;
      st.deflectorHitCount += 1;
      const intensity = Math.min(1, Math.max(0.28, preSpeed / 14));
      impacts.push({ kind: 'deflector', intensity });
    }

    const fretAudioCooldown = relSpeed < 1.2 ? 0.045 : 0.025;
    if (hitFret && st.spinElapsed - this.lastFretSoundElapsed > fretAudioCooldown) {
      this.lastFretSoundElapsed = st.spinElapsed;
      st.fretBounceCount += 1;
      const intensity = Math.min(1, Math.max(0.08, relSpeed / 8.5));
      impacts.push({ kind: 'fret', intensity });
    } else if (touchingPocket && !this.wasTouchingPocket && preVel.y < -1.2) {
      const intensity = Math.min(0.8, Math.abs(preVel.y) / 8.0);
      if (intensity > 0.2) {
        impacts.push({ kind: 'fret', intensity });
      }
    }
    this.wasTouchingPocket = touchingPocket;

    // Phase progression driven purely by Rapier geometry & kinematics
    if (st.phase === 'rim_orbit') {
      if (r < WHEEL_DIMENSIONS.APRON_OUTER_R - 0.10) {
        st.phase = 'gravity_drop';
      }
    } else if (st.phase === 'gravity_drop') {
      if (hitDeflector || r <= WHEEL_DIMENSIONS.APRON_INNER_R + 0.06) {
        st.phase = 'deflector_chaos';
        st.chaosElapsed = 0;
      }
    } else if (st.phase === 'deflector_chaos') {
      // Track pocket crossings as well in case ball skims just above pocket bed
      if (r <= WHEEL_DIMENSIONS.POCKET_OUTER_R + 0.1) {
        const curPocket = pocketIndexFromAngles(angle, st.wheelAngle);
        if (curPocket !== st.lastCrossedPocket) {
          st.lastCrossedPocket = curPocket;
          if (!hitFret && st.spinElapsed - this.lastFretSoundElapsed > 0.032) {
            this.lastFretSoundElapsed = st.spinElapsed;
            st.fretBounceCount += 1;
            const intensity = Math.min(1, Math.max(0.14, relSpeed / 9.0));
            impacts.push({ kind: 'fret', intensity });
          }
        }
      }

      const inPocketRing =
        r >= WHEEL_DIMENSIONS.POCKET_INNER_R - 0.04 &&
        r <= WHEEL_DIMENSIONS.POCKET_OUTER_R + 0.06;
      // Tighter calm threshold lets Rapier play out real intra-pocket fret bounces before final micro-settle
      const isCalm =
        inPocketRing &&
        Math.abs(relVt) < 0.30 &&
        Math.abs(vr) < 0.28 &&
        Math.abs(vel.y) < 0.32 &&
        pos.y <= bowlSurfaceY(r) + WHEEL_DIMENSIONS.BALL_RADIUS + 0.032;

      if (isCalm) {
        this.settleHoldTimer += dt;
      } else {
        this.settleHoldTimer = Math.max(0, this.settleHoldTimer - dt * 1.6);
      }

      const settledNaturally = this.settleHoldTimer >= 0.48;
      const forceSettle = st.spinElapsed > 16.5;

      if (settledNaturally || forceSettle) {
        const winningIdx = pocketIndexFromAngles(angle, st.wheelAngle);
        const pocketCenterWorld = normalizeAngle(
          st.wheelAngle + getLocalPocketAngle(winningIdx)
        );
        const rawOffset = shortestAngleDiff(angle, pocketCenterWorld);
        // Clamp natural resting offset safely inside brass pocket frets (max non-clipping ~0.020 rad)
        this.settledAngleOffset = Math.max(-0.017, Math.min(0.017, rawOffset));
        this.settledRadiusTarget = Math.max(1.76, Math.min(2.02, r));
        this.settledMicroTimer = 0;
        this.settledMicroAmp = Math.min(
          1.0,
          Math.max(0.45, Math.hypot(relVt, vr, vel.y * 0.5) / 0.36)
        );

        st.phase = 'settled';
        st.settledPocketIndex = winningIdx;
        st.winningNumber = EUROPEAN_WHEEL_SEQUENCE[winningIdx];
        st.ballVy = 0;
        st.ballVr = 0;
        st.surfaceSpeed = 0;
        st.isTouchingSurface = true;
        this.ballBody.setBodyType(
          this.rapier.RigidBodyType.KinematicPositionBased,
          true
        );
        impacts.push({ kind: 'pocket_drop', intensity: 0.95 });
      }
    }
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.eventQueue.free();
    this.world.free();
  }
}
