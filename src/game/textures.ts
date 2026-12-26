import * as THREE from 'three';

export interface ProceduralTextureSet {
  asphaltMap: THREE.CanvasTexture;
  asphaltRoughness: THREE.CanvasTexture;
  concreteMap: THREE.CanvasTexture;
  hazardConcreteMap: THREE.CanvasTexture;
  containerOlive: THREE.CanvasTexture;
  containerRust: THREE.CanvasTexture;
  containerSlate: THREE.CanvasTexture;
  containerRoughness: THREE.CanvasTexture;
  woodCrateMap: THREE.CanvasTexture;
  barrelRedMap: THREE.CanvasTexture;
  fenceAlphaMap: THREE.CanvasTexture;
  contactShadowMap: THREE.CanvasTexture;
  glowSpriteMap: THREE.CanvasTexture;
  smokeSpriteMap: THREE.CanvasTexture;
  muzzleFlashMap: THREE.CanvasTexture;
  skyMap: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

// Deterministic seeded pseudo-random so textures look consistent & intentional
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  anisotropy: number,
  repeatX = 1,
  repeatY = 1,
  wrap = THREE.RepeatWrapping,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = wrap;
  tex.wrapT = wrap;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

function buildAsphalt(anisotropy: number): {
  map: THREE.CanvasTexture;
  roughness: THREE.CanvasTexture;
} {
  const size = 512;
  const rand = mulberry32(101);
  const [c, ctx] = makeCanvas(size, size);
  const [rc, rctx] = makeCanvas(size, size);

  ctx.fillStyle = '#2d333b';
  ctx.fillRect(0, 0, size, size);
  rctx.fillStyle = '#d4d4d4';
  rctx.fillRect(0, 0, size, size);

  // Subtle macro variation patches & damp streaks
  for (let i = 0; i < 42; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 40 + rand() * 110;
    const damp = rand() > 0.62;
    const g = ctx.createRadialGradient(x, y, 4, x, y, r);
    if (damp) {
      g.addColorStop(0, 'rgba(24, 29, 36, 0.36)');
      g.addColorStop(1, 'rgba(24, 29, 36, 0)');
    } else {
      g.addColorStop(0, 'rgba(66, 72, 82, 0.2)');
      g.addColorStop(1, 'rgba(66, 72, 82, 0)');
    }
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();

    if (damp) {
      const rg = rctx.createRadialGradient(x, y, 6, x, y, r * 0.85);
      rg.addColorStop(0, 'rgba(72, 72, 72, 0.8)');
      rg.addColorStop(1, 'rgba(210, 210, 210, 0)');
      rctx.fillStyle = rg;
      rctx.beginPath();
      rctx.arc(x, y, r * 0.85, 0, Math.PI * 2);
      rctx.fill();
    }
  }

  // Fine mineral aggregate speckle
  for (let i = 0; i < 16000; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const v = 34 + Math.floor(rand() * 38);
    ctx.fillStyle = `rgb(${v},${v + 2},${v + 6})`;
    ctx.fillRect(x, y, rand() > 0.7 ? 2 : 1, 1.5);
  }

  // Hairline asphalt cracks
  ctx.strokeStyle = 'rgba(12, 15, 19, 0.65)';
  ctx.lineWidth = 1.4;
  for (let i = 0; i < 10; i++) {
    let cx = rand() * size;
    let cy = rand() * size;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    for (let s = 0; s < 8; s++) {
      cx += (rand() - 0.5) * 44;
      cy += (rand() - 0.5) * 44;
      ctx.lineTo(cx, cy);
    }
    ctx.stroke();
  }

  return {
    map: finalizeTexture(c, true, anisotropy, 12, 12),
    roughness: finalizeTexture(rc, false, anisotropy, 12, 12),
  };
}

function buildConcrete(anisotropy: number, withHazard: boolean): THREE.CanvasTexture {
  const size = 256;
  const rand = mulberry32(withHazard ? 203 : 202);
  const [c, ctx] = makeCanvas(size, size);

  ctx.fillStyle = '#6c7075';
  ctx.fillRect(0, 0, size, size);

  // Grime patches
  for (let i = 0; i < 36; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 18 + rand() * 56;
    const dark = rand() > 0.45;
    const g = ctx.createRadialGradient(x, y, 2, x, y, r);
    g.addColorStop(0, dark ? 'rgba(54, 58, 60, 0.25)' : 'rgba(148, 152, 155, 0.18)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Formwork seams
  ctx.strokeStyle = 'rgba(30, 34, 38, 0.35)';
  ctx.lineWidth = 2;
  ctx.strokeRect(2, 2, size - 4, size - 4);
  ctx.beginPath();
  ctx.moveTo(0, size * 0.5);
  ctx.lineTo(size, size * 0.5);
  ctx.stroke();

  // Weathering rain streaks from top
  for (let i = 0; i < 28; i++) {
    const x = rand() * size;
    const len = 30 + rand() * 90;
    const g = ctx.createLinearGradient(x, 0, x, len);
    g.addColorStop(0, 'rgba(36, 38, 34, 0.26)');
    g.addColorStop(1, 'rgba(36, 38, 34, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(x, 0, 2 + rand() * 5, len);
  }

  // Speckles
  for (let i = 0; i < 2600; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const v = 80 + Math.floor(rand() * 55);
    ctx.fillStyle = `rgba(${v},${v},${v},0.35)`;
    ctx.fillRect(x, y, 2, 2);
  }

  if (withHazard) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 14, size, 38);
    ctx.clip();
    ctx.fillStyle = '#c88f27';
    ctx.fillRect(0, 14, size, 38);
    ctx.fillStyle = '#1c1f24';
    for (let x = -48; x < size + 48; x += 40) {
      ctx.beginPath();
      ctx.moveTo(x, 14);
      ctx.lineTo(x + 20, 14);
      ctx.lineTo(x - 4, 52);
      ctx.lineTo(x - 24, 52);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
    // Distress over stripe
    ctx.fillStyle = 'rgba(85, 89, 92, 0.26)';
    for (let i = 0; i < 80; i++) {
      ctx.fillRect(rand() * size, 14 + rand() * 38, 4 + rand() * 8, 2 + rand() * 3);
    }
  }

  return finalizeTexture(c, true, anisotropy, 1, 1);
}

function buildContainer(
  anisotropy: number,
  baseHex: string,
  ribLight: string,
  ribDark: string,
  seed: number,
): THREE.CanvasTexture {
  const w = 512;
  const h = 256;
  const rand = mulberry32(seed);
  const [c, ctx] = makeCanvas(w, h);

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, w, h);

  // Corrugation ribs
  const ribW = 16;
  for (let x = 0; x < w; x += ribW) {
    ctx.fillStyle = ribDark;
    ctx.fillRect(x, 0, 5, h);
    ctx.fillStyle = ribLight;
    ctx.fillRect(x + 6, 0, 5, h);
  }

  // Steel frame border
  ctx.strokeStyle = 'rgba(20, 22, 24, 0.55)';
  ctx.lineWidth = 14;
  ctx.strokeRect(7, 7, w - 14, h - 14);

  // Rust patches near base and corners
  for (let i = 0; i < 42; i++) {
    const x = rand() * w;
    const y = h - rand() * 96;
    const r = 12 + rand() * 34;
    const g = ctx.createRadialGradient(x, y, 2, x, y, r);
    g.addColorStop(0, 'rgba(92, 46, 26, 0.5)');
    g.addColorStop(1, 'rgba(92, 46, 26, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Subtle quarantine stencil stripes
  ctx.fillStyle = 'rgba(232, 226, 206, 0.28)';
  ctx.fillRect(36, 48, 72, 10);
  ctx.fillRect(36, 66, 46, 6);
  ctx.fillRect(36, 78, 58, 6);

  return finalizeTexture(c, true, anisotropy, 1, 1);
}

function buildContainerRoughness(anisotropy: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 128);
  const rand = mulberry32(411);
  ctx.fillStyle = '#999999';
  ctx.fillRect(0, 0, 256, 128);
  for (let x = 0; x < 256; x += 8) {
    ctx.fillStyle = '#b4b4b4';
    ctx.fillRect(x, 0, 3, 128);
  }
  for (let i = 0; i < 80; i++) {
    ctx.fillStyle = rand() > 0.5 ? 'rgba(215,215,215,0.35)' : 'rgba(110,110,110,0.3)';
    ctx.fillRect(rand() * 256, rand() * 128, 12 + rand() * 24, 6 + rand() * 18);
  }
  return finalizeTexture(c, false, anisotropy, 1, 1);
}

function buildWoodCrate(anisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const rand = mulberry32(512);
  const [c, ctx] = makeCanvas(size, size);

  ctx.fillStyle = '#6f5539';
  ctx.fillRect(0, 0, size, size);

  // Horizontal planks
  for (let y = 0; y < size; y += 32) {
    ctx.fillStyle = rand() > 0.5 ? '#785c3e' : '#654c32';
    ctx.fillRect(0, y, size, 30);
    ctx.fillStyle = 'rgba(28, 18, 10, 0.5)';
    ctx.fillRect(0, y + 30, size, 2);
  }

  // Diagonal brace & border frame
  ctx.strokeStyle = '#806243';
  ctx.lineWidth = 22;
  ctx.strokeRect(11, 11, size - 22, size - 22);
  ctx.beginPath();
  ctx.moveTo(20, 20);
  ctx.lineTo(size - 20, size - 20);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(32, 22, 12, 0.45)';
  ctx.lineWidth = 3;
  ctx.strokeRect(22, 22, size - 44, size - 44);

  return finalizeTexture(c, true, anisotropy, 1, 1);
}

function buildBarrelRed(anisotropy: number): THREE.CanvasTexture {
  const w = 256;
  const h = 256;
  const rand = mulberry32(613);
  const [c, ctx] = makeCanvas(w, h);

  ctx.fillStyle = '#9e241b';
  ctx.fillRect(0, 0, w, h);

  // Rolling hoops shading
  ctx.fillStyle = '#6e1610';
  ctx.fillRect(0, 74, w, 12);
  ctx.fillRect(0, 170, w, 12);
  ctx.fillStyle = '#bd352b';
  ctx.fillRect(0, 86, w, 4);
  ctx.fillRect(0, 182, w, 4);

  // Caution band
  ctx.fillStyle = '#d99a26';
  ctx.fillRect(0, 110, w, 34);
  ctx.fillStyle = '#1f1f22';
  for (let x = -20; x < w + 40; x += 48) {
    ctx.beginPath();
    ctx.moveTo(x, 110);
    ctx.lineTo(x + 22, 110);
    ctx.lineTo(x + 6, 144);
    ctx.lineTo(x - 16, 144);
    ctx.closePath();
    ctx.fill();
  }

  // Scratches
  ctx.fillStyle = 'rgba(42, 14, 10, 0.35)';
  for (let i = 0; i < 90; i++) {
    ctx.fillRect(rand() * w, rand() * h, 2 + rand() * 8, 2 + rand() * 14);
  }

  return finalizeTexture(c, true, anisotropy, 1, 1);
}

function buildFenceAlpha(anisotropy: number): THREE.CanvasTexture {
  const size = 128;
  const [c, ctx] = makeCanvas(size, size);
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, size, size);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 4;
  const step = 32;
  for (let i = -size; i <= size * 2; i += step) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + size, size);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(i, size);
    ctx.lineTo(i + size, 0);
    ctx.stroke();
  }
  return finalizeTexture(c, false, anisotropy, 6, 2);
}

function buildRadialTexture(
  size: number,
  stops: Array<[number, string]>,
  isColor: boolean,
): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(size, size);
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (const [offset, color] of stops) g.addColorStop(offset, color);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function buildMuzzleFlashTexture(): THREE.CanvasTexture {
  const size = 256;
  const [c, ctx] = makeCanvas(size, size);
  ctx.clearRect(0, 0, size, size);
  ctx.save();
  ctx.translate(size / 2, size / 2);

  // Outer spiky flare
  const rays = 8;
  for (let i = 0; i < rays; i++) {
    ctx.save();
    ctx.rotate((i / rays) * Math.PI * 2 + 0.12);
    const len = i % 2 === 0 ? 118 : 74;
    const g = ctx.createLinearGradient(0, 0, len, 0);
    g.addColorStop(0, 'rgba(255, 250, 210, 0.98)');
    g.addColorStop(0.35, 'rgba(255, 178, 60, 0.85)');
    g.addColorStop(1, 'rgba(255, 92, 16, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(0, -14);
    ctx.lineTo(len, 0);
    ctx.lineTo(0, 14);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // Hot white core
  const cg = ctx.createRadialGradient(0, 0, 2, 0, 0, 48);
  cg.addColorStop(0, 'rgba(255,255,255,1)');
  cg.addColorStop(0.45, 'rgba(255,214,120,0.85)');
  cg.addColorStop(1, 'rgba(255,130,30,0)');
  ctx.fillStyle = cg;
  ctx.beginPath();
  ctx.arc(0, 0, 48, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function buildSkyDomeTexture(): THREE.CanvasTexture {
  const w = 1024;
  const h = 512;
  const rand = mulberry32(999);
  const [c, ctx] = makeCanvas(w, h);

  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#091019');
  g.addColorStop(0.36, '#142233');
  g.addColorStop(0.5, '#25374a');
  g.addColorStop(0.56, '#364454');
  g.addColorStop(0.65, '#19212c');
  g.addColorStop(1, '#0e1319');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);

  // Faint stars in upper sky
  for (let i = 0; i < 240; i++) {
    const x = rand() * w;
    const y = rand() * h * 0.42;
    const alpha = 0.25 + rand() * 0.6;
    const r = rand() > 0.9 ? 1.5 : 1;
    ctx.fillStyle = `rgba(220, 232, 250, ${alpha.toFixed(2)})`;
    ctx.fillRect(x, y, r, r);
  }

  // Soft moon glow band near horizon
  const mg = ctx.createRadialGradient(w * 0.68, h * 0.34, 4, w * 0.68, h * 0.34, 130);
  mg.addColorStop(0, 'rgba(218, 232, 255, 0.92)');
  mg.addColorStop(0.14, 'rgba(180, 208, 240, 0.45)');
  mg.addColorStop(0.5, 'rgba(72, 102, 136, 0.14)');
  mg.addColorStop(1, 'rgba(20, 34, 51, 0)');
  ctx.fillStyle = mg;
  ctx.beginPath();
  ctx.arc(w * 0.68, h * 0.34, 130, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.needsUpdate = true;
  return tex;
}

export function createProceduralTextures(anisotropy: number): ProceduralTextureSet {
  const safeAniso = Math.max(1, anisotropy);
  const asphalt = buildAsphalt(safeAniso);
  const concreteMap = buildConcrete(safeAniso, false);
  const hazardConcreteMap = buildConcrete(safeAniso, true);
  const containerOlive = buildContainer(safeAniso, '#414c3c', '#4c5947', '#323b2e', 301);
  const containerRust = buildContainer(safeAniso, '#5f372b', '#6d4133', '#46261d', 302);
  const containerSlate = buildContainer(safeAniso, '#364452', '#425261', '#28333d', 303);
  const containerRoughness = buildContainerRoughness(safeAniso);
  const woodCrateMap = buildWoodCrate(safeAniso);
  const barrelRedMap = buildBarrelRed(safeAniso);
  const fenceAlphaMap = buildFenceAlpha(safeAniso);
  const contactShadowMap = buildRadialTexture(
    128,
    [
      [0, 'rgba(0,0,0,0.68)'],
      [0.45, 'rgba(0,0,0,0.34)'],
      [1, 'rgba(0,0,0,0)'],
    ],
    true,
  );
  const glowSpriteMap = buildRadialTexture(
    128,
    [
      [0, 'rgba(255,255,255,1)'],
      [0.3, 'rgba(255,240,200,0.55)'],
      [0.65, 'rgba(255,200,120,0.16)'],
      [1, 'rgba(255,180,90,0)'],
    ],
    true,
  );
  const smokeSpriteMap = buildRadialTexture(
    128,
    [
      [0, 'rgba(255,255,255,0.85)'],
      [0.5, 'rgba(220,220,220,0.4)'],
      [1, 'rgba(180,180,180,0)'],
    ],
    true,
  );
  const muzzleFlashMap = buildMuzzleFlashTexture();
  const skyMap = buildSkyDomeTexture();

  const all: THREE.Texture[] = [
    asphalt.map,
    asphalt.roughness,
    concreteMap,
    hazardConcreteMap,
    containerOlive,
    containerRust,
    containerSlate,
    containerRoughness,
    woodCrateMap,
    barrelRedMap,
    fenceAlphaMap,
    contactShadowMap,
    glowSpriteMap,
    smokeSpriteMap,
    muzzleFlashMap,
    skyMap,
  ];

  return {
    asphaltMap: asphalt.map,
    asphaltRoughness: asphalt.roughness,
    concreteMap,
    hazardConcreteMap,
    containerOlive,
    containerRust,
    containerSlate,
    containerRoughness,
    woodCrateMap,
    barrelRedMap,
    fenceAlphaMap,
    contactShadowMap,
    glowSpriteMap,
    smokeSpriteMap,
    muzzleFlashMap,
    skyMap,
    dispose: () => {
      for (const tex of all) tex.dispose();
    },
  };
}
