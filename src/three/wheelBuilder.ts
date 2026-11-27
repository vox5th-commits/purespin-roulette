import * as THREE from 'three';
import {
  EUROPEAN_WHEEL_SEQUENCE,
  POCKET_ARC,
  POCKET_COUNT,
  getPocketColor,
} from '../roulette/constants';
import {
  WHEEL_DIMENSIONS,
  bowlSurfaceY,
  getLocalPocketAngle,
} from '../roulette/physics';
import type { ProceduralTextureSet } from './proceduralTextures';

export interface RouletteWheelRig {
  root: THREE.Group;
  rotorGroup: THREE.Group;
  ballMesh: THREE.Mesh;
  ballShadowMesh: THREE.Mesh;
  winningHighlightMesh: THREE.Mesh;
  setWinningHighlight: (pocketIndex: number | null) => void;
  dispose: () => void;
}

/**
 * Builds a custom sloped radial ring BufferGeometry in the XZ plane with exact top-down planar UVs
 * aligned to createNumberRingTexture():
 *   For local angle a: x = r * sin(a), z = r * cos(a)
 *   u = 0.5 + x / (2 * outerR), v = 0.5 - z / (2 * outerR)
 */
function createSlopedRadialRingGeometry(
  innerR: number,
  outerR: number,
  innerY: number,
  outerY: number,
  segments = 111
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segments; i++) {
    const theta = (i / segments) * Math.PI * 2;
    const s = Math.sin(theta);
    const c = Math.cos(theta);

    // Inner vertex
    const ix = innerR * s;
    const iz = innerR * c;
    positions.push(ix, innerY, iz);
    uvs.push(0.5 + ix / (2 * outerR), 0.5 - iz / (2 * outerR));

    // Outer vertex
    const ox = outerR * s;
    const oz = outerR * c;
    positions.push(ox, outerY, oz);
    uvs.push(0.5 + ox / (2 * outerR), 0.5 - oz / (2 * outerR));
  }

  for (let i = 0; i < segments; i++) {
    const a = i * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    // Outward/upward (+Y) right-handed counter-clockwise winding
    indices.push(a, b, c);
    indices.push(b, d, c);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds an individual pie-wedge pocket trough geometry for pocket `pocketIndex`.
 */
function createPocketSectorGeometry(
  innerR: number,
  outerR: number,
  yInner: number,
  yOuter: number,
  centerAngle: number,
  arc: number
): THREE.BufferGeometry {
  const halfArc = arc * 0.485;
  const subSegs = 4;
  const positions: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= subSegs; i++) {
    const a = centerAngle - halfArc + (i / subSegs) * (halfArc * 2);
    const s = Math.sin(a);
    const c = Math.cos(a);
    positions.push(innerR * s, yInner, innerR * c);
    positions.push(outerR * s, yOuter, outerR * c);
  }

  for (let i = 0; i < subSegs; i++) {
    const a = i * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    // Upward (+Y) winding
    indices.push(a, b, c);
    indices.push(b, d, c);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Constructs a hyper-realistic composite 3D European Roulette Wheel (10+ distinct mechanical parts):
 *  1. Woven green casino felt surround deck
 *  2. Grounded contact shadow beneath the mahogany bowl
 *  3. Heavy lacquered mahogany outer bowl (`LatheGeometry` with rim lip, ball track groove, sloped apron)
 *  4. Polished brass decorative outer/inner bowl trim rings
 *  5. 8 beveled metallic diamond deflectors (alternating horizontal & vertical canoe profiles)
 *  6. Rotating inner rotor deck with 37 individual recessed emerald/crimson/obsidian pockets
 *  7. High-resolution sloped European Number Ring (`0, 32, 15, ... 26`)
 *  8. 37 InstancedMesh beveled brushed-brass pocket divider frets
 *  9. Ornate brushed-brass central turret spindle (`LatheGeometry` tiered cone + finial + 4 cross-arms with spherical knobs)
 * 10. Glossy ivory/ceramic ball + subtle dynamic ground contact shadow
 * 11. Subtle gold winning-pocket highlight frame
 */
export function buildRouletteWheel(
  textures: ProceduralTextureSet
): RouletteWheelRig {
  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const root = new THREE.Group();

  // --- Shared PBR Materials (distinct roughness/metalness contrast >= 0.25 between adjacent parts) ---
  const feltMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.feltMap,
      bumpMap: textures.feltBump,
      bumpScale: 0.015,
      roughness: 0.92,
      metalness: 0.0,
    })
  );

  const mahoganyMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: textures.mahoganyMap,
      bumpMap: textures.mahoganyBump,
      bumpScale: 0.012,
      roughness: 0.24,
      metalness: 0.04,
      clearcoat: 1.0,
      clearcoatRoughness: 0.07,
      reflectivity: 0.9,
    })
  );

  const darkMahoganyMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0x3a160c,
      map: textures.mahoganyMap,
      roughness: 0.32,
      metalness: 0.05,
      clearcoat: 0.85,
      clearcoatRoughness: 0.12,
    })
  );

  const brushedBrassMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: textures.brushedBrassMap,
      bumpMap: textures.brushedBrassBump,
      bumpScale: 0.008,
      metalness: 0.94,
      roughness: 0.2,
      clearcoat: 0.3,
      clearcoatRoughness: 0.2,
    })
  );

  const polishedChromeBrassMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xf4df9c,
      metalness: 0.97,
      roughness: 0.1,
      clearcoat: 0.6,
      clearcoatRoughness: 0.08,
    })
  );

  const numberRingMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.numberRingMap,
      roughness: 0.34,
      metalness: 0.12,
    })
  );

  const pocketGreenMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x0b6b3a,
      roughness: 0.42,
      metalness: 0.08,
    })
  );
  const pocketRedMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xa61922,
      roughness: 0.42,
      metalness: 0.08,
    })
  );
  const pocketBlackMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x15171c,
      roughness: 0.42,
      metalness: 0.08,
    })
  );

  // --- 1. Woven Green Casino Felt Surround Table ---
  const tableGeo = track(new THREE.CylinderGeometry(16, 16, 0.2, 64));
  const tableMesh = new THREE.Mesh(tableGeo, feltMat);
  tableMesh.position.y = -0.14;
  tableMesh.receiveShadow = true;
  root.add(tableMesh);

  // Soft contact shadow directly under outer mahogany bowl
  const bowlShadowGeo = track(new THREE.CircleGeometry(5.15, 64));
  const bowlShadowMat = track(
    new THREE.MeshBasicMaterial({
      map: textures.contactShadowMap,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
    })
  );
  const bowlShadow = new THREE.Mesh(bowlShadowGeo, bowlShadowMat);
  bowlShadow.rotation.x = -Math.PI / 2;
  bowlShadow.position.y = -0.02;
  root.add(bowlShadow);

  // --- 2. Heavy Lacquered Mahogany Outer Bowl (LatheGeometry) ---
  // Matches exact WHEEL_DIMENSIONS so ball track & sloped apron contact physics 1:1
  const bowlProfile: THREE.Vector2[] = [
    new THREE.Vector2(2.84, 0.0),
    new THREE.Vector2(4.62, 0.0), // Broad heavy base seated on felt
    new THREE.Vector2(4.68, 0.25),
    new THREE.Vector2(4.58, 0.92), // Outer curved wood wall
    new THREE.Vector2(4.48, 1.24), // Rounded outer rim crown
    new THREE.Vector2(4.24, 1.32), // Top rim lip
    new THREE.Vector2(4.08, 1.26), // Inner rim overhang (retains high-speed ball!)
    new THREE.Vector2(WHEEL_DIMENSIONS.TRACK_WALL_R, 1.05), // Ball track outer vertical wall
    new THREE.Vector2(WHEEL_DIMENSIONS.TRACK_RADIUS, bowlSurfaceY(WHEEL_DIMENSIONS.TRACK_RADIUS)), // Upper wooden ball track groove
    new THREE.Vector2(3.78, bowlSurfaceY(3.78)), // Track lip drop-off
    new THREE.Vector2(3.52, bowlSurfaceY(3.52)), // Upper sloped apron
    new THREE.Vector2(3.30, bowlSurfaceY(3.30)), // Deflector ring elevation
    new THREE.Vector2(3.05, bowlSurfaceY(3.05)), // Lower sloped apron
    new THREE.Vector2(2.86, bowlSurfaceY(2.86)), // Inner apron edge above rotor
    new THREE.Vector2(2.84, 0.42), // Small vertical step down to rotor gap
    new THREE.Vector2(2.84, 0.0),
  ];
  const bowlGeo = track(new THREE.LatheGeometry(bowlProfile, 96));
  const bowlMesh = new THREE.Mesh(bowlGeo, mahoganyMat);
  bowlMesh.castShadow = true;
  bowlMesh.receiveShadow = true;
  root.add(bowlMesh);

  // Decorative recessed brass inlay ring around the mahogany bowl rim
  const rimInlayGeo = track(new THREE.TorusGeometry(4.36, 0.032, 12, 96));
  const rimInlayMesh = new THREE.Mesh(rimInlayGeo, brushedBrassMat);
  rimInlayMesh.rotation.x = Math.PI / 2;
  rimInlayMesh.position.y = 1.285;
  root.add(rimInlayMesh);

  // Inner dark wooden well floor beneath rotor so no gap ever shows void
  const wellBaseGeo = track(new THREE.CylinderGeometry(2.9, 2.9, 0.2, 64));
  const wellBaseMesh = new THREE.Mesh(wellBaseGeo, darkMahoganyMat);
  wellBaseMesh.position.y = 0.08;
  root.add(wellBaseMesh);

  // --- 3. 8 Metallic Diamond-Shaped Deflectors on Sloped Wooden Apron ---
  const diamondShape = new THREE.Shape();
  diamondShape.moveTo(0, 0.19);
  diamondShape.lineTo(0.085, 0);
  diamondShape.lineTo(0, -0.19);
  diamondShape.lineTo(-0.085, 0);
  diamondShape.closePath();

  const diamondGeo = track(
    new THREE.ExtrudeGeometry(diamondShape, {
      depth: 0.055,
      bevelEnabled: true,
      bevelThickness: 0.02,
      bevelSize: 0.018,
      bevelSegments: 3,
    })
  );
  diamondGeo.center();

  const apronSlopeAngle = Math.atan2(
    bowlSurfaceY(WHEEL_DIMENSIONS.APRON_OUTER_R) -
      bowlSurfaceY(WHEEL_DIMENSIONS.APRON_INNER_R),
    WHEEL_DIMENSIONS.APRON_OUTER_R - WHEEL_DIMENSIONS.APRON_INNER_R
  );

  for (let i = 0; i < WHEEL_DIMENSIONS.DEFLECTOR_COUNT; i++) {
    const angle = (i / WHEEL_DIMENSIONS.DEFLECTOR_COUNT) * Math.PI * 2;
    const holder = new THREE.Group();
    const r = WHEEL_DIMENSIONS.DEFLECTOR_R;
    holder.position.set(
      Math.sin(angle) * r,
      bowlSurfaceY(r) + 0.035,
      Math.cos(angle) * r
    );
    // Align radially outward along +Z, then tilt flush with sloped mahogany apron
    holder.rotation.y = angle;
    holder.rotation.x = Math.PI / 2 - apronSlopeAngle;

    const diamondMesh = new THREE.Mesh(diamondGeo, polishedChromeBrassMat);
    // Authentic European wheels alternate horizontal (tangential) and vertical (radial) canoes!
    if (i % 2 === 1) {
      diamondMesh.rotation.z = Math.PI / 2;
    }
    diamondMesh.castShadow = true;
    diamondMesh.receiveShadow = true;
    holder.add(diamondMesh);
    root.add(holder);
  }

  // --- 4. Rotating Inner Rotor Group ---
  const rotorGroup = new THREE.Group();
  root.add(rotorGroup);

  // 4a. High-resolution European Number Ring (sloped ring matching bowlSurfaceY)
  const numberRingGeo = track(
    createSlopedRadialRingGeometry(
      WHEEL_DIMENSIONS.NUMBER_RING_INNER_R,
      WHEEL_DIMENSIONS.NUMBER_RING_OUTER_R,
      0.34,
      0.56,
      111
    )
  );
  const numberRingMesh = new THREE.Mesh(numberRingGeo, numberRingMat);
  numberRingMesh.receiveShadow = true;
  rotorGroup.add(numberRingMesh);

  // Outer brass lip ring framing the rotating number ring
  const rotorOuterBrassGeo = track(
    new THREE.TorusGeometry(WHEEL_DIMENSIONS.NUMBER_RING_OUTER_R - 0.01, 0.025, 10, 96)
  );
  const rotorOuterBrass = new THREE.Mesh(rotorOuterBrassGeo, brushedBrassMat);
  rotorOuterBrass.rotation.x = Math.PI / 2;
  rotorOuterBrass.position.y = 0.565;
  rotorGroup.add(rotorOuterBrass);

  // Separator brass collar between number ring and recessed pockets
  const pocketOuterCollarGeo = track(
    new THREE.TorusGeometry(WHEEL_DIMENSIONS.POCKET_OUTER_R, 0.024, 10, 96)
  );
  const pocketOuterCollar = new THREE.Mesh(pocketOuterCollarGeo, brushedBrassMat);
  pocketOuterCollar.rotation.x = Math.PI / 2;
  pocketOuterCollar.position.y = 0.345;
  rotorGroup.add(pocketOuterCollar);

  // Inner brass ring around central cone
  const pocketInnerCollarGeo = track(
    new THREE.TorusGeometry(WHEEL_DIMENSIONS.POCKET_INNER_R, 0.026, 10, 96)
  );
  const pocketInnerCollar = new THREE.Mesh(pocketInnerCollarGeo, brushedBrassMat);
  pocketInnerCollar.rotation.x = Math.PI / 2;
  pocketInnerCollar.position.y = 0.30;
  rotorGroup.add(pocketInnerCollar);

  // 4b. 37 Individual Recessed Pocket Troughs (Emerald / Crimson / Obsidian)
  for (let i = 0; i < POCKET_COUNT; i++) {
    const num = EUROPEAN_WHEEL_SEQUENCE[i];
    const color = getPocketColor(num);
    const mat =
      color === 'green'
        ? pocketGreenMat
        : color === 'red'
          ? pocketRedMat
          : pocketBlackMat;

    const pocketGeo = track(
      createPocketSectorGeometry(
        WHEEL_DIMENSIONS.POCKET_INNER_R,
        WHEEL_DIMENSIONS.POCKET_OUTER_R,
        0.245,
        0.265,
        getLocalPocketAngle(i),
        POCKET_ARC
      )
    );
    const pocketMesh = new THREE.Mesh(pocketGeo, mat);
    pocketMesh.receiveShadow = true;
    rotorGroup.add(pocketMesh);
  }

  // 4c. 37 InstancedMesh Beveled Brushed-Brass Pocket Frets (40% exposed height: 0.0416 above pocket floor)
  const fretLength =
    WHEEL_DIMENSIONS.POCKET_OUTER_R - WHEEL_DIMENSIONS.POCKET_INNER_R + 0.03;
  const fretGeo = track(new THREE.BoxGeometry(0.032, 0.0536, fretLength));
  const fretsInstanced = new THREE.InstancedMesh(
    fretGeo,
    polishedChromeBrassMat,
    POCKET_COUNT
  );
  fretsInstanced.castShadow = true;
  fretsInstanced.receiveShadow = true;

  const dummy = new THREE.Object3D();
  dummy.rotation.order = 'YXZ';
  const fretMidR =
    (WHEEL_DIMENSIONS.POCKET_OUTER_R + WHEEL_DIMENSIONS.POCKET_INNER_R) * 0.5;
  const fretSlope = -Math.atan2(
    0.265 - 0.245,
    WHEEL_DIMENSIONS.POCKET_OUTER_R - WHEEL_DIMENSIONS.POCKET_INNER_R
  );
  for (let i = 0; i < POCKET_COUNT; i++) {
    // Fret seats into pocket floor (bottom 0.243 at mid, top 0.2966 = +0.0416 proud above 0.255 floor)
    const boundaryAngle = -(i + 0.5) * POCKET_ARC;
    dummy.position.set(
      Math.sin(boundaryAngle) * fretMidR,
      0.2698,
      Math.cos(boundaryAngle) * fretMidR
    );
    dummy.rotation.set(fretSlope, boundaryAngle, 0);
    dummy.updateMatrix();
    fretsInstanced.setMatrixAt(i, dummy.matrix);
  }
  fretsInstanced.instanceMatrix.needsUpdate = true;
  fretsInstanced.computeBoundingSphere();
  rotorGroup.add(fretsInstanced);

  // 4d. Central Ornate Brushed-Brass Turret Spindle + Mahogany Cone
  const coneProfile: THREE.Vector2[] = [
    new THREE.Vector2(1.56, 0.24),
    new THREE.Vector2(1.48, 0.36),
    new THREE.Vector2(1.05, 0.54),
    new THREE.Vector2(0.56, 0.72),
    new THREE.Vector2(0.42, 0.76),
    new THREE.Vector2(0.0, 0.76),
  ];
  const coneGeo = track(new THREE.LatheGeometry(coneProfile, 64));
  const coneMesh = new THREE.Mesh(coneGeo, mahoganyMat);
  coneMesh.castShadow = true;
  coneMesh.receiveShadow = true;
  rotorGroup.add(coneMesh);

  // Ornate stepped brushed-brass turret column & finial cap
  const turretProfile: THREE.Vector2[] = [
    new THREE.Vector2(0.54, 0.72),
    new THREE.Vector2(0.50, 0.80),
    new THREE.Vector2(0.32, 0.86),
    new THREE.Vector2(0.24, 1.06),
    new THREE.Vector2(0.30, 1.15),
    new THREE.Vector2(0.26, 1.24),
    new THREE.Vector2(0.18, 1.38),
    new THREE.Vector2(0.25, 1.48),
    new THREE.Vector2(0.22, 1.62),
    new THREE.Vector2(0.12, 1.75),
    new THREE.Vector2(0.0, 1.80),
  ];
  const turretGeo = track(new THREE.LatheGeometry(turretProfile, 48));
  const turretMesh = new THREE.Mesh(turretGeo, brushedBrassMat);
  turretMesh.castShadow = true;
  turretMesh.receiveShadow = true;
  rotorGroup.add(turretMesh);

  // 4 Classic Monte Carlo Turret Cross-Arms + Turned Spherical Brass Knobs
  const armRodGeo = track(new THREE.CylinderGeometry(0.036, 0.045, 0.78, 16));
  const armKnobGeo = track(new THREE.SphereGeometry(0.088, 20, 16));
  const armCollarGeo = track(new THREE.TorusGeometry(0.06, 0.015, 10, 20));

  for (let k = 0; k < 4; k++) {
    const armAngle = (k * Math.PI) / 2;
    const armGroup = new THREE.Group();
    armGroup.position.y = 1.26;
    armGroup.rotation.y = armAngle;

    const rod = new THREE.Mesh(armRodGeo, brushedBrassMat);
    rod.rotation.z = Math.PI / 2;
    rod.position.x = 0.42;
    rod.castShadow = true;
    armGroup.add(rod);

    const collar = new THREE.Mesh(armCollarGeo, polishedChromeBrassMat);
    collar.rotation.y = Math.PI / 2;
    collar.position.x = 0.68;
    armGroup.add(collar);

    const knob = new THREE.Mesh(armKnobGeo, polishedChromeBrassMat);
    knob.position.x = 0.82;
    knob.castShadow = true;
    armGroup.add(knob);

    rotorGroup.add(armGroup);
  }

  // 4e. Winning Pocket Subtle Gold Glow Frame (visible only when settled)
  const winHighlightGeo = track(
    createPocketSectorGeometry(
      WHEEL_DIMENSIONS.POCKET_INNER_R + 0.02,
      WHEEL_DIMENSIONS.POCKET_OUTER_R - 0.02,
      0.278,
      0.295,
      0,
      POCKET_ARC * 0.92
    )
  );
  const winHighlightMat = track(
    new THREE.MeshBasicMaterial({
      color: 0xf7d774,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );
  const winningHighlightMesh = new THREE.Mesh(winHighlightGeo, winHighlightMat);
  winningHighlightMesh.visible = false;
  rotorGroup.add(winningHighlightMesh);

  // --- 5. Glossy Ivory / Ceramic Roulette Ball + Grounded Contact Shadow ---
  const ballGeo = track(
    new THREE.SphereGeometry(WHEEL_DIMENSIONS.BALL_RADIUS, 28, 24)
  );
  const ballMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xfbf7ec,
      roughness: 0.07,
      metalness: 0.02,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      reflectivity: 1.0,
    })
  );
  const ballMesh = new THREE.Mesh(ballGeo, ballMat);
  ballMesh.castShadow = true;
  ballMesh.receiveShadow = false;
  root.add(ballMesh);

  const ballShadowGeo = track(
    new THREE.CircleGeometry(WHEEL_DIMENSIONS.BALL_RADIUS * 1.45, 20)
  );
  const ballShadowMat = track(
    new THREE.MeshBasicMaterial({
      map: textures.contactShadowMap,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    })
  );
  const ballShadowMesh = new THREE.Mesh(ballShadowGeo, ballShadowMat);
  ballShadowMesh.rotation.x = -Math.PI / 2;
  root.add(ballShadowMesh);

  const setWinningHighlight = (pocketIndex: number | null) => {
    if (pocketIndex === null) {
      winningHighlightMesh.visible = false;
    } else {
      winningHighlightMesh.visible = true;
      winningHighlightMesh.rotation.y = getLocalPocketAngle(pocketIndex);
    }
  };

  return {
    root,
    rotorGroup,
    ballMesh,
    ballShadowMesh,
    winningHighlightMesh,
    setWinningHighlight,
    dispose: () => {
      for (const d of disposables) {
        d.dispose();
      }
    },
  };
}
