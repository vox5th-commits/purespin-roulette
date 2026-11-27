import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { soundEngine } from '../audio/rouletteAudio';
import {
  WHEEL_DIMENSIONS,
  bowlSurfaceY,
  createInitialPhysicsState,
  type RoulettePhysicsState,
  type SpinPhase,
} from '../roulette/physics';
import {
  RapierRouletteSimulation,
  initRapier,
} from '../roulette/rapierPhysics';
import { createProceduralTextures } from './proceduralTextures';
import { buildRouletteWheel } from './wheelBuilder';

export type CameraMode = 'cinematic' | 'topdown' | 'lowangle';

export interface SpinLaunchConfig {
  roundId: number;
  seed: number;
  power: number;
  startWheelAngle: number;
  startedAt: number;
}

export interface RouletteCanvasProps {
  /** Whether Screen B (3D Wheel View) is currently visible */
  active: boolean;
  /** Synchronized deterministic spin payload from server */
  spinConfig: SpinLaunchConfig | null;
  /** Manual camera angle preset */
  cameraMode: CameraMode;
  /** Called only when discrete SpinPhase transitions occur (never at 60Hz) */
  onPhaseChange: (phase: SpinPhase) => void;
  /** Called once when the ball settles into the winning pocket */
  onSettled: (winningNumber: number, pocketIndex: number, roundId: number) => void;
}

// Pre-allocated zero-GC scratch vectors for render loop
const _targetCamPos = new THREE.Vector3();
const _targetLookAt = new THREE.Vector3();
const _currentLookAt = new THREE.Vector3(0, 0.4, 0);

function detectSoftwareGl(): boolean {
  if (typeof document === 'undefined') return false;
  try {
    const probeCanvas = document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

export function RouletteCanvas({
  active,
  spinConfig,
  cameraMode,
  onPhaseChange,
  onSettled,
}: RouletteCanvasProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);

  // Store reactive props & callbacks in refs so the WebGL renderer mounts ONCE and never resets
  const activeRef = useRef(active);
  const cameraModeRef = useRef<CameraMode>(cameraMode);
  const onPhaseChangeRef = useRef(onPhaseChange);
  const onSettledRef = useRef(onSettled);
  const fallbackStateRef = useRef<RoulettePhysicsState>(
    createInitialPhysicsState(1337)
  );
  const rapierSimRef = useRef<RapierRouletteSimulation | null>(null);
  const pendingSpinConfigRef = useRef<SpinLaunchConfig | null>(null);
  const lastSpinRoundRef = useRef<number>(-1);
  const resumeLoopRef = useRef<(() => void) | null>(null);
  const wheelRigSetHighlightRef = useRef<((idx: number | null) => void) | null>(
    null
  );
  const reportedPhaseRef = useRef<SpinPhase>('idle');
  const settledReportedForRoundRef = useRef<number>(-1);

  activeRef.current = active;
  cameraModeRef.current = cameraMode;
  onPhaseChangeRef.current = onPhaseChange;
  onSettledRef.current = onSettled;

  // Warm up Rapier WASM immediately on mount even while user is on Betting Table
  useEffect(() => {
    void initRapier();
  }, []);

  const applySynchronizedLaunch = (
    sim: RapierRouletteSimulation,
    cfg: SpinLaunchConfig
  ) => {
    sim.launchSpin({
      seed: cfg.seed,
      power: cfg.power,
      startWheelAngle: cfg.startWheelAngle,
    });
    const elapsedSec = Math.max(0, (Date.now() - cfg.startedAt) / 1000);
    if (elapsedSec > 0.25) {
      const catchUpSteps = Math.min(25 * 60, Math.floor(elapsedSec * 60));
      for (let i = 0; i < catchUpSteps && sim.state.phase !== 'settled'; i++) {
        sim.step(1 / 60);
      }
    }
    reportedPhaseRef.current = sim.state.phase;
    settledReportedForRoundRef.current = -1;
    wheelRigSetHighlightRef.current?.(
      sim.state.phase === 'settled' ? sim.state.settledPocketIndex : null
    );
    onPhaseChangeRef.current(sim.state.phase);
    if (sim.state.phase !== 'settled') {
      soundEngine.startContinuousLoops();
    }
  };

  // Trigger a new synchronized spin whenever spinConfig.roundId advances
  useEffect(() => {
    if (!spinConfig) return;
    if (spinConfig.roundId !== lastSpinRoundRef.current) {
      lastSpinRoundRef.current = spinConfig.roundId;
      const sim = rapierSimRef.current;
      if (sim) {
        applySynchronizedLaunch(sim, spinConfig);
      } else {
        pendingSpinConfigRef.current = spinConfig;
        reportedPhaseRef.current = 'rim_orbit';
        settledReportedForRoundRef.current = -1;
        wheelRigSetHighlightRef.current?.(null);
        onPhaseChangeRef.current('rim_orbit');
      }
      resumeLoopRef.current?.();
    }
  }, [spinConfig]);

  // Resume rendering immediately when Screen B becomes active
  useEffect(() => {
    if (active) {
      resumeLoopRef.current?.();
    } else {
      soundEngine.stopContinuousLoops();
    }
  }, [active]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareGl();

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.setPixelRatio(
      isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2)
    );
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.setAttribute('data-testid', 'roulette-3d-canvas');
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0b0807);
    scene.fog = new THREE.FogExp2(0x0b0807, 0.022);

    // Mandatory procedural RoomEnvironment via PMREMGenerator for realistic mahogany lacquer & brass reflections
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmremGenerator.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    roomEnv.dispose();
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 80);
    camera.position.set(0, 7.2, 8.2);
    camera.lookAt(0, 0.4, 0);

    // --- Studio Casino 3-Point Lighting Rig ---
    // Warm overhead casino key light with tight orthographic shadow frustum
    const keyLight = new THREE.DirectionalLight(0xffe9c7, 2.35);
    keyLight.position.set(3.2, 11.5, 4.4);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 24;
    const d = 5.5;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    // Subtle cool/warm hemisphere fill so mahogany underside and brass frets stay richly detailed
    const hemiLight = new THREE.HemisphereLight(0xd9e4f5, 0x3a2012, 0.72);
    scene.add(hemiLight);

    // Warm golden rim backlight to sculpt brass turret & clearcoat mahogany rim
    const rimLight = new THREE.DirectionalLight(0xffd08a, 1.15);
    rimLight.position.set(-5.2, 5.8, -6.4);
    scene.add(rimLight);

    // Overhead warm spotlight accent onto central turret & pockets (no extra shadow map cost)
    const accentPoint = new THREE.PointLight(0xffdfa8, 14, 16, 1.8);
    accentPoint.position.set(0, 5.2, 0.8);
    scene.add(accentPoint);

    // --- Build Procedural Textures & Composite 3D European Roulette Wheel ---
    const textures = createProceduralTextures(renderer);
    const wheelRig = buildRouletteWheel(textures);
    scene.add(wheelRig.root);
    wheelRigSetHighlightRef.current = wheelRig.setWinningHighlight;

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Handle responsive resize via ResizeObserver
    let currentAspect = 1;
    const updateSize = () => {
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      currentAspect = w / h;
      // Widen FOV slightly on narrow mobile portrait so the full mahogany wheel fits gracefully
      camera.fov = currentAspect < 0.75 ? 50 : 40;
      camera.aspect = currentAspect;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    };
    updateSize();

    const resizeObserver = new ResizeObserver(updateSize);
    resizeObserver.observe(container);

    const handleContextLost = (e: Event) => {
      e.preventDefault();
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);

    // --- Animation Loop (software-WebGL paced via afterDraw, GPU via rAF) ---
    let disposed = false;
    let loopRunning = false;
    let frameId = 0;
    let lastTimestamp = performance.now();
    let idleSwayTime = 0;

    // Initialize Rapier3D rigid-body world asynchronously (usually < 20ms)
    void RapierRouletteSimulation.create(1337).then((sim) => {
      if (disposed) {
        sim.dispose();
        return;
      }
      rapierSimRef.current = sim;
      if (pendingSpinConfigRef.current !== null) {
        const cfg = pendingSpinConfigRef.current;
        pendingSpinConfigRef.current = null;
        applySynchronizedLaunch(sim, cfg);
      }
    });

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync =
        typeof gl.fenceSync === 'function'
          ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
          : null;
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const status = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
        if (status === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    const computeCameraTargets = (
      phys: RoulettePhysicsState,
      mode: CameraMode,
      aspect: number,
      swayT: number
    ) => {
      // Adaptive distance factor so portrait mobile (aspect ~0.46) frames the entire 9.3-unit mahogany wheel cleanly
      const portraitScale =
        aspect < 1
          ? Math.min(2.15, Math.max(1.0, 1.06 / Math.max(aspect, 0.44)))
          : 1.0;

      const ballX = Math.sin(phys.ballAngle) * phys.ballRadius;
      const ballZ = Math.cos(phys.ballAngle) * phys.ballRadius;

      if (mode === 'topdown') {
        _targetCamPos.set(0, 12.2 * portraitScale, 0.55);
        _targetLookAt.set(0, 0.2, 0);
        return;
      }

      if (mode === 'lowangle') {
        const swayX = Math.sin(swayT * 0.25) * 0.85;
        _targetCamPos.set(
          swayX,
          3.5 * Math.min(1.4, portraitScale),
          8.6 * portraitScale
        );
        _targetLookAt.set(0, 0.72, 0);
        return;
      }

      // Dynamic Cinematic Camera Choreography across the 4 physics phases
      if (phys.phase === 'idle') {
        const orbitAngle = Math.sin(swayT * 0.22) * 0.35;
        const dist = 7.9 * portraitScale;
        _targetCamPos.set(
          Math.sin(orbitAngle) * dist,
          6.8 * portraitScale,
          Math.cos(orbitAngle) * dist
        );
        _targetLookAt.set(0, 0.45, 0);
      } else if (phys.phase === 'rim_orbit') {
        // Establishing angled casino shot showing full mahogany rim + high-speed ball orbit
        _targetCamPos.set(
          0.7 * portraitScale,
          7.6 * portraitScale,
          7.3 * portraitScale
        );
        _targetLookAt.set(0, 0.45, 0);
      } else if (
        phys.phase === 'gravity_drop' ||
        phys.phase === 'deflector_chaos'
      ) {
        // Closer tracking shot angled slightly toward ball drop & diamond deflectors
        const focusScale = portraitScale * 0.78;
        _targetCamPos.set(
          ballX * 0.22,
          6.2 * focusScale,
          5.3 * focusScale + ballZ * 0.14
        );
        _targetLookAt.set(ballX * 0.28, 0.42, ballZ * 0.28);
      } else {
        // Phase 4 (settled): Dramatic top-down zoom onto the winning pocket
        // Slight +Z look offset keeps the winning pocket framed cleanly above the bottom result card
        const zoomScale =
          aspect < 1 ? Math.min(1.45, portraitScale * 0.72) : 0.88;
        _targetCamPos.set(
          ballX * 0.52,
          5.6 * zoomScale,
          ballZ * 0.52 + 1.35 * zoomScale
        );
        _targetLookAt.set(ballX * 0.65, 0.25, ballZ * 0.65 + 0.52);
      }
    };

    const tick = () => {
      if (disposed) return;

      // Pause GPU/CPU rendering cleanly while user is on Screen A (Betting Table)
      if (!activeRef.current) {
        loopRunning = false;
        return;
      }

      const now = performance.now();
      const rawDt = Math.min((now - lastTimestamp) / 1000, 0.35);
      lastTimestamp = now;
      idleSwayTime += rawDt;

      const sim = rapierSimRef.current;
      const impacts = sim ? sim.step(rawDt) : [];
      const phys = sim ? sim.state : fallbackStateRef.current;

      // Fire procedural Web Audio events driven by real Rapier collision events
      for (const impact of impacts) {
        soundEngine.playImpact(impact.kind, impact.intensity);
      }
      soundEngine.updateContinuousPhysics(
        phys.surfaceSpeed,
        phys.wheelOmega,
        phys.isTouchingSurface,
        phys.phase !== 'idle',
        phys.ballAngle
      );

      // Emit discrete phase change callbacks (never per-frame React setState!)
      if (sim && phys.phase !== reportedPhaseRef.current) {
        reportedPhaseRef.current = phys.phase;
        onPhaseChangeRef.current(phys.phase);
      }

      // Notify once upon pocket settlement
      if (
        sim &&
        phys.phase === 'settled' &&
        phys.winningNumber !== null &&
        phys.settledPocketIndex !== null &&
        settledReportedForRoundRef.current !== lastSpinRoundRef.current
      ) {
        settledReportedForRoundRef.current = lastSpinRoundRef.current;
        wheelRig.setWinningHighlight(phys.settledPocketIndex);
        onSettledRef.current(
          phys.winningNumber,
          phys.settledPocketIndex,
          lastSpinRoundRef.current
        );
      }

      // Sync 3D rotor & ivory ball transforms
      wheelRig.rotorGroup.rotation.y = phys.wheelAngle;
      const bx = Math.sin(phys.ballAngle) * phys.ballRadius;
      const bz = Math.cos(phys.ballAngle) * phys.ballRadius;
      wheelRig.ballMesh.position.set(bx, phys.ballY, bz);

      // Sync real Rapier 3D rigid-body quaternion rotation during spin and final pocket micro-rattle
      if (sim && phys.phase !== 'idle') {
        wheelRig.ballMesh.quaternion.set(
          sim.state.ballQuaternion[0],
          sim.state.ballQuaternion[1],
          sim.state.ballQuaternion[2],
          sim.state.ballQuaternion[3]
        );
      }

      // Grounded contact shadow directly underneath the ball on the curved bowl/pocket surface
      const surfY = bowlSurfaceY(phys.ballRadius);
      const heightAboveSurface = Math.max(
        0,
        phys.ballY - WHEEL_DIMENSIONS.BALL_RADIUS - surfY
      );
      wheelRig.ballShadowMesh.position.set(bx, surfY + 0.012, bz);
      const shadowScale = 1 + heightAboveSurface * 1.4;
      wheelRig.ballShadowMesh.scale.setScalar(shadowScale);
      (wheelRig.ballShadowMesh.material as THREE.MeshBasicMaterial).opacity =
        Math.max(0.15, 0.58 - heightAboveSurface * 0.75);

      // Smooth exponential camera damping
      computeCameraTargets(phys, cameraModeRef.current, currentAspect, idleSwayTime);
      const camLambda = phys.phase === 'settled' ? 3.8 : 4.6;
      camera.position.x = THREE.MathUtils.damp(
        camera.position.x,
        _targetCamPos.x,
        camLambda,
        rawDt
      );
      camera.position.y = THREE.MathUtils.damp(
        camera.position.y,
        _targetCamPos.y,
        camLambda,
        rawDt
      );
      camera.position.z = THREE.MathUtils.damp(
        camera.position.z,
        _targetCamPos.z,
        camLambda,
        rawDt
      );

      _currentLookAt.x = THREE.MathUtils.damp(
        _currentLookAt.x,
        _targetLookAt.x,
        camLambda,
        rawDt
      );
      _currentLookAt.y = THREE.MathUtils.damp(
        _currentLookAt.y,
        _targetLookAt.y,
        camLambda,
        rawDt
      );
      _currentLookAt.z = THREE.MathUtils.damp(
        _currentLookAt.z,
        _targetLookAt.z,
        camLambda,
        rawDt
      );
      camera.lookAt(_currentLookAt);

      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = window.requestAnimationFrame(tick);
      }
    };

    const startLoop = () => {
      if (disposed || loopRunning || !activeRef.current) return;
      loopRunning = true;
      lastTimestamp = performance.now();
      // Ensure container dimensions are fresh after switching visibility
      updateSize();
      tick();
    };

    resumeLoopRef.current = startLoop;
    if (activeRef.current) {
      startLoop();
    }

    return () => {
      disposed = true;
      loopRunning = false;
      resumeLoopRef.current = null;
      wheelRigSetHighlightRef.current = null;
      window.cancelAnimationFrame(frameId);
      window.clearTimeout(frameId);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener(
        'webglcontextlost',
        handleContextLost
      );
      soundEngine.stopContinuousLoops();
      rapierSimRef.current?.dispose();
      rapierSimRef.current = null;
      wheelRig.dispose();
      textures.dispose();
      envTarget.dispose();
      renderer.dispose();
      if (renderer.domElement.parentElement === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <div
      ref={mountRef}
      className="h-full w-full overflow-hidden bg-[#0b0807]"
      aria-label="3D 유러피안 룰렛 휠 캔버스"
    />
  );
}
