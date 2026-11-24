import * as THREE from 'three';
import {
  EUROPEAN_WHEEL_SEQUENCE,
  POCKET_ARC,
  POCKET_COUNT,
  getPocketColor,
} from '../roulette/constants';

export interface ProceduralTextureSet {
  mahoganyMap: THREE.CanvasTexture;
  mahoganyBump: THREE.CanvasTexture;
  numberRingMap: THREE.CanvasTexture;
  feltMap: THREE.CanvasTexture;
  feltBump: THREE.CanvasTexture;
  brushedBrassMap: THREE.CanvasTexture;
  brushedBrassBump: THREE.CanvasTexture;
  contactShadowMap: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

/**
 * Generates rich lacquered mahogany wood grain albedo + grayscale bump texture.
 */
function createMahoganyTextures(maxAnisotropy: number): {
  map: THREE.CanvasTexture;
  bump: THREE.CanvasTexture;
} {
  const size = 1024;
  const [albedoCanvas, ctx] = makeCanvas(size, size);
  const [bumpCanvas, bCtx] = makeCanvas(size, size);

  // Warm deep mahogany base (strictly vertical gradient so wrapS has zero seam)
  const grad = ctx.createLinearGradient(0, 0, 0, size);
  grad.addColorStop(0, '#4c1e12');
  grad.addColorStop(0.32, '#642817');
  grad.addColorStop(0.68, '#3f160c');
  grad.addColorStop(1, '#4c1e12');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  // Organic wood grain bands (periodic in Y and uniform in X for seamless lathe wrap)
  for (let y = 0; y < size; y += 2) {
    const t = y / size;
    for (let layer = 0; layer < 3; layer++) {
      const freq = 3 + layer * 4;
      const wave =
        Math.sin(t * Math.PI * 2 * freq + layer * 1.7) * 0.5 +
        Math.sin(t * Math.PI * 2 * (freq + 2)) * 0.35 +
        Math.cos(t * Math.PI * 14 + layer) * 0.15;

      const dark = wave > 0.15;
      ctx.fillStyle = dark
        ? `rgba(24, 7, 4, ${0.09 + Math.abs(wave) * 0.16})`
        : `rgba(138, 62, 34, ${0.06 + Math.abs(wave) * 0.1})`;
      ctx.fillRect(0, y, size, 2);

      const bumpLum = Math.round(128 + wave * 34);
      bCtx.fillStyle = `rgb(${bumpLum},${bumpLum},${bumpLum})`;
      bCtx.fillRect(0, y, size, 2);
    }
  }

  // Fine horizontal mahogany pore fibers (wrapped modulo size so edges match seamlessly)
  for (let i = 0; i < 2400; i++) {
    const x = (i * 197.3) % size;
    const y = (i * 73.7) % size;
    const len = 18 + (i % 70);
    const alpha = 0.08 + (i % 5) * 0.025;
    const color =
      i % 3 === 0
        ? `rgba(18, 5, 2, ${alpha})`
        : `rgba(155, 76, 42, ${alpha * 0.65})`;
    const bumpColor =
      i % 2 === 0 ? 'rgba(95,95,95,0.28)' : 'rgba(160,160,160,0.22)';

    ctx.fillStyle = color;
    bCtx.fillStyle = bumpColor;
    ctx.fillRect(x, y, len, 1.5);
    bCtx.fillRect(x, y, len, 1.5);
    if (x + len > size) {
      const overflow = x + len - size;
      ctx.fillRect(0, y, overflow, 1.5);
      bCtx.fillRect(0, y, overflow, 1.5);
    }
  }

  const map = new THREE.CanvasTexture(albedoCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(3, 1);
  map.anisotropy = maxAnisotropy;

  const bump = new THREE.CanvasTexture(bumpCanvas);
  bump.wrapS = THREE.RepeatWrapping;
  bump.wrapT = THREE.RepeatWrapping;
  bump.repeat.set(3, 1);
  bump.anisotropy = maxAnisotropy;

  return { map, bump };
}

/**
 * Generates ultra-sharp 2048x2048 radial European Roulette Number Ring texture.
 * Exact alignment with wheelBuilder radial UVs:
 *   canvasAngle(i) = Math.PI / 2 + i * POCKET_ARC
 * where Pocket 0 (green) sits at bottom (+Z in 3D) and advances clockwise: 0, 32, 15, 19...
 */
function createNumberRingTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 2048;
  const [canvas, ctx] = makeCanvas(size, size);
  const cx = size / 2;
  const cy = size / 2;
  const outerR = size * 0.5;
  const innerR = outerR * (2.24 / 2.84); // Matches WHEEL_DIMENSIONS.NUMBER_RING_INNER_R / OUTER_R

  ctx.fillStyle = '#0e0c0a';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < POCKET_COUNT; i++) {
    const num = EUROPEAN_WHEEL_SEQUENCE[i];
    const color = getPocketColor(num);

    const centerAngle = Math.PI / 2 + i * POCKET_ARC;
    const startAngle = centerAngle - POCKET_ARC / 2;
    const endAngle = centerAngle + POCKET_ARC / 2;

    // Sector fill with rich satin gradient
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, outerR, startAngle, endAngle);
    ctx.arc(cx, cy, innerR, endAngle, startAngle, true);
    ctx.closePath();

    const radialGrad = ctx.createRadialGradient(cx, cy, innerR, cx, cy, outerR);
    if (color === 'green') {
      radialGrad.addColorStop(0, '#0a5e35');
      radialGrad.addColorStop(0.55, '#117a46');
      radialGrad.addColorStop(1, '#084b2a');
    } else if (color === 'red') {
      radialGrad.addColorStop(0, '#8d141c');
      radialGrad.addColorStop(0.55, '#b61b25');
      radialGrad.addColorStop(1, '#791017');
    } else {
      radialGrad.addColorStop(0, '#101216');
      radialGrad.addColorStop(0.55, '#1c1f26');
      radialGrad.addColorStop(1, '#0b0c10');
    }
    ctx.fillStyle = radialGrad;
    ctx.fill();

    // Fine brushed gold radial divider line between sectors
    ctx.strokeStyle = '#d4af37';
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.restore();

    // Crisp gold-ivory European numeral oriented radially
    const textR = (outerR + innerR) * 0.5;
    ctx.save();
    ctx.translate(
      cx + Math.cos(centerAngle) * textR,
      cy + Math.sin(centerAngle) * textR
    );
    // Orient numeral upright when looking toward the center of the wheel from outside
    ctx.rotate(centerAngle + Math.PI / 2);

    ctx.font = '700 84px "Georgia", "Times New Roman", serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // Subtle dark drop shadow for razor legibility
    ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
    ctx.fillText(String(num), 0, 4);

    // Warm ivory-gold numeral fill
    ctx.fillStyle = '#f8f0dc';
    ctx.fillText(String(num), 0, 0);
    ctx.restore();
  }

  // Outer & inner decorative champagne gold pinstripe rings
  const ringRadii = [outerR - 8, outerR - 20, innerR + 10];
  ringRadii.forEach((r, idx) => {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.strokeStyle = idx === 1 ? 'rgba(230, 200, 110, 0.5)' : '#d7b24a';
    ctx.lineWidth = idx === 1 ? 3 : 8;
    ctx.stroke();
  });

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = maxAnisotropy;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Generates woven green casino felt albedo + micro-weave bump texture.
 */
function createFeltTextures(maxAnisotropy: number): {
  map: THREE.CanvasTexture;
  bump: THREE.CanvasTexture;
} {
  const size = 512;
  const [albedoCanvas, ctx] = makeCanvas(size, size);
  const [bumpCanvas, bCtx] = makeCanvas(size, size);

  ctx.fillStyle = '#0c4f2e';
  ctx.fillRect(0, 0, size, size);

  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  // Diagonal woven baize threads
  for (let i = 0; i < size; i += 4) {
    ctx.fillStyle = i % 8 === 0 ? 'rgba(255,255,255,0.032)' : 'rgba(0,0,0,0.05)';
    ctx.fillRect(i, 0, 2, size);
    ctx.fillRect(0, i, size, 2);

    bCtx.fillStyle = i % 8 === 0 ? '#969696' : '#6c6c6c';
    bCtx.fillRect(i, 0, 2, size);
    bCtx.fillRect(0, i, size, 2);
  }

  // Soft fibrous wool grain
  for (let i = 0; i < 6000; i++) {
    const x = (i * 131.7) % size;
    const y = (i * 293.3) % size;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(32, 130, 74, 0.14)' : 'rgba(4, 24, 14, 0.16)';
    ctx.fillRect(x, y, 2, 2);
    bCtx.fillStyle = i % 2 === 0 ? 'rgba(175,175,175,0.22)' : 'rgba(85,85,85,0.22)';
    bCtx.fillRect(x, y, 2, 2);
  }

  const map = new THREE.CanvasTexture(albedoCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(6, 6);
  map.anisotropy = maxAnisotropy;

  const bump = new THREE.CanvasTexture(bumpCanvas);
  bump.wrapS = THREE.RepeatWrapping;
  bump.wrapT = THREE.RepeatWrapping;
  bump.repeat.set(6, 6);
  bump.anisotropy = maxAnisotropy;

  return { map, bump };
}

/**
 * Generates brushed brass metallic albedo + fine hairline brushed bump map.
 */
function createBrushedBrassTextures(maxAnisotropy: number): {
  map: THREE.CanvasTexture;
  bump: THREE.CanvasTexture;
} {
  const size = 512;
  const [albedoCanvas, ctx] = makeCanvas(size, size);
  const [bumpCanvas, bCtx] = makeCanvas(size, size);

  const grad = ctx.createLinearGradient(0, 0, 0, size);
  grad.addColorStop(0, '#d8b55c');
  grad.addColorStop(0.5, '#e6c978');
  grad.addColorStop(1, '#c39c42');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  for (let y = 0; y < size; y++) {
    const v = Math.sin(y * 1.37) * 0.5 + Math.cos(y * 3.91) * 0.5;
    ctx.fillStyle =
      v > 0 ? `rgba(255, 246, 210, ${v * 0.1})` : `rgba(85, 60, 15, ${-v * 0.1})`;
    ctx.fillRect(0, y, size, 1);

    const lum = Math.round(128 + v * 32);
    bCtx.fillStyle = `rgb(${lum},${lum},${lum})`;
    bCtx.fillRect(0, y, size, 1);
  }

  const map = new THREE.CanvasTexture(albedoCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = maxAnisotropy;

  const bump = new THREE.CanvasTexture(bumpCanvas);
  bump.wrapS = THREE.RepeatWrapping;
  bump.wrapT = THREE.RepeatWrapping;
  bump.anisotropy = maxAnisotropy;

  return { map, bump };
}

/**
 * Generates a soft radial contact shadow disc texture for grounding the wheel and ivory ball.
 */
function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size, size);
  const grad = ctx.createRadialGradient(
    size / 2,
    size / 2,
    size * 0.08,
    size / 2,
    size / 2,
    size * 0.5
  );
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.72)');
  grad.addColorStop(0.45, 'rgba(0, 0, 0, 0.34)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

export function createProceduralTextures(
  renderer: THREE.WebGLRenderer
): ProceduralTextureSet {
  const maxAnisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const mahogany = createMahoganyTextures(maxAnisotropy);
  const numberRingMap = createNumberRingTexture(maxAnisotropy);
  const felt = createFeltTextures(maxAnisotropy);
  const brass = createBrushedBrassTextures(maxAnisotropy);
  const contactShadowMap = createContactShadowTexture();

  return {
    mahoganyMap: mahogany.map,
    mahoganyBump: mahogany.bump,
    numberRingMap,
    feltMap: felt.map,
    feltBump: felt.bump,
    brushedBrassMap: brass.map,
    brushedBrassBump: brass.bump,
    contactShadowMap,
    dispose: () => {
      mahogany.map.dispose();
      mahogany.bump.dispose();
      numberRingMap.dispose();
      felt.map.dispose();
      felt.bump.dispose();
      brass.map.dispose();
      brass.bump.dispose();
      contactShadowMap.dispose();
    },
  };
}
