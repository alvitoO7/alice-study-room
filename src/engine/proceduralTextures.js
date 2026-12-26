// ============================================================================
// Procedural PBR Material Atlas ("One Texture, Many Materials")
// Generates rich tactile surface maps at boot:
//  - Multi-plank walnut hardwood floor (albedo + bump)
//  - Warm Venetian plaster walls (albedo + bump)
//  - Rich walnut furniture grain (albedo + bump)
//  - Woven oatmeal bouclé area rug with terracotta trim (albedo + bump)
//  - Shared linen/micro-detail bump map
//  - Painterly gallery posters, high-res Wall Clock dial, Live Wall Calendar,
//    Ruled Notebook pages, and glare-free Laptop LCD display
// ============================================================================
import * as THREE from 'three';

function _defaultFormatClockDisplay(now = new Date()) {
  const fullDays = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const shortMonths = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
  const dateNum = now.getDate();
  const year = now.getFullYear();
  return {
    dayName: fullDays[now.getDay()],
    shortMonth: shortMonths[now.getMonth()],
    dateNum,
    year,
    dateKey: `${year}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(dateNum).padStart(2, '0')}`,
  };
}

function _defaultGetScheduleItemForDate(now = new Date()) {
  const dayIdx = now.getDay();
  const hour = now.getHours();
  const tab = (hour >= 17 || hour < 5)
    ? 'evening'
    : (dayIdx === 0 || dayIdx === 6 ? 'weekend' : 'morning');
  const defaultVibes = {
    evening: 'Cozy Study Evening',
    morning: 'Morning Focus',
    weekend: 'Slow Weekend',
  };
  return { slotId: `${tab}:${dayIdx}`, vibe: defaultVibes[tab] || 'Study Day' };
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createRoomMaterialMaps({ mobile = false } = {}) {
  const rand = mulberry32(42107);

  // 1. Rich Walnut Wood Albedo + Bump (512px desktop / 256px mobile -> 75% less mobile Canvas2D+VRAM!)
  const wSize = mobile ? 256 : 512;
  const woodC = document.createElement('canvas');
  woodC.width = wSize;
  woodC.height = wSize;
  const wCtx = woodC.getContext('2d');

  const bumpC = document.createElement('canvas');
  bumpC.width = wSize;
  bumpC.height = wSize;
  const bCtx = bumpC.getContext('2d');

  for (let y = 0; y < wSize; y++) {
    const fy = y / wSize;
    const wave = Math.sin(fy * Math.PI * 16.0) * 0.5
      + Math.sin(fy * Math.PI * 44.0 + 1.4) * 0.3
      + Math.sin(fy * Math.PI * 108.0) * 0.2;
    const tone = wave * 15;
    const r = Math.max(0, Math.min(255, Math.round(136 + tone)));
    const g = Math.max(0, Math.min(255, Math.round(94 + tone * 0.72)));
    const b = Math.max(0, Math.min(255, Math.round(62 + tone * 0.52)));
    wCtx.fillStyle = `rgb(${r},${g},${b})`;
    wCtx.fillRect(0, y, wSize, 1);

    const bv = Math.max(0, Math.min(255, Math.round(128 + wave * 34)));
    bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bCtx.fillRect(0, y, wSize, 1);
  }
  const streakCount = mobile ? 140 : 240;
  for (let i = 0; i < streakCount; i++) {
    const y = rand() * wSize;
    const h = 0.6 + rand() * 2.1;
    const dark = rand() > 0.35;
    wCtx.fillStyle = dark ? 'rgba(38, 22, 12, 0.14)' : 'rgba(196, 150, 102, 0.08)';
    wCtx.fillRect(0, y, wSize, h);
    bCtx.fillStyle = dark ? 'rgba(78, 78, 78, 0.26)' : 'rgba(176, 176, 176, 0.18)';
    bCtx.fillRect(0, y, wSize, h);
  }
  [Math.round(wSize / 3), Math.round((wSize * 2) / 3)].forEach((py) => {
    wCtx.fillStyle = 'rgba(30, 16, 8, 0.24)';
    wCtx.fillRect(0, py, wSize, 1.5);
    bCtx.fillStyle = 'rgba(28, 28, 28, 0.48)';
    bCtx.fillRect(0, py, wSize, 2);
  });

  const woodMap = new THREE.CanvasTexture(woodC);
  woodMap.wrapS = THREE.RepeatWrapping;
  woodMap.wrapT = THREE.RepeatWrapping;
  woodMap.repeat.set(2.2, 1.4);
  woodMap.anisotropy = mobile ? 2 : 4;
  woodMap.colorSpace = THREE.SRGBColorSpace;

  const woodBump = new THREE.CanvasTexture(bumpC);
  woodBump.wrapS = THREE.RepeatWrapping;
  woodBump.wrapT = THREE.RepeatWrapping;
  woodBump.repeat.set(2.2, 1.4);

  // 2. Multi-Plank Staggered Hardwood Floor (512 desktop / 256 mobile)
  const fSize = mobile ? 256 : 512;
  const fScale = fSize / 512;
  const flC = document.createElement('canvas');
  flC.width = fSize;
  flC.height = fSize;
  const flCtx = flC.getContext('2d');
  const flBC = document.createElement('canvas');
  flBC.width = fSize;
  flBC.height = fSize;
  const flBCtx = flBC.getContext('2d');

  flCtx.scale(fScale, fScale);
  flBCtx.scale(fScale, fScale);
  flCtx.fillStyle = '#4e3525';
  flCtx.fillRect(0, 0, 512, 512);
  flBCtx.fillStyle = '#808080';
  flBCtx.fillRect(0, 0, 512, 512);

  const plankRows = 8;
  const plankH = 512 / plankRows;
  for (let row = 0; row < plankRows; row++) {
    const y0 = row * plankH;
    const offset = ((row * 173) % 256);
    const cuts = [0, offset, offset + 256, 512].filter((v, idx, a) => v <= 512 && a.indexOf(v) === idx).sort((a, b) => a - b);
    for (let c = 0; c < cuts.length - 1; c++) {
      const x0 = cuts[c];
      const pw = cuts[c + 1] - x0;
      const tint = (rand() - 0.5) * 24;
      const pr = Math.round(92 + tint);
      const pg = Math.round(64 + tint * 0.72);
      const pb = Math.round(45 + tint * 0.52);
      flCtx.fillStyle = `rgb(${pr},${pg},${pb})`;
      flCtx.fillRect(x0 + 1, y0 + 1, Math.max(1, pw - 2), plankH - 2);

      for (let g = 0; g < 18; g++) {
        const gy = y0 + 2 + rand() * (plankH - 4);
        flCtx.fillStyle = rand() > 0.4 ? 'rgba(34, 20, 11, 0.14)' : 'rgba(164, 122, 82, 0.08)';
        flCtx.fillRect(x0 + 1, gy, Math.max(1, pw - 2), 1 + rand() * 2);
        flBCtx.fillStyle = rand() > 0.4 ? 'rgba(104,104,104,0.28)' : 'rgba(154,154,154,0.20)';
        flBCtx.fillRect(x0 + 1, gy, Math.max(1, pw - 2), 1.5);
      }

      flCtx.strokeStyle = 'rgba(24, 14, 8, 0.55)';
      flCtx.lineWidth = 2;
      flCtx.strokeRect(x0 + 0.5, y0 + 0.5, pw - 1, plankH - 1);
      flBCtx.strokeStyle = 'rgb(28,28,28)';
      flBCtx.lineWidth = 2.5;
      flBCtx.strokeRect(x0 + 0.5, y0 + 0.5, pw - 1, plankH - 1);
    }
  }
  const floorMap = new THREE.CanvasTexture(flC);
  floorMap.wrapS = THREE.RepeatWrapping;
  floorMap.wrapT = THREE.RepeatWrapping;
  floorMap.repeat.set(4.5, 4.5);
  floorMap.anisotropy = mobile ? 2 : 4;
  floorMap.colorSpace = THREE.SRGBColorSpace;

  const floorBump = new THREE.CanvasTexture(flBC);
  floorBump.wrapS = THREE.RepeatWrapping;
  floorBump.wrapT = THREE.RepeatWrapping;
  floorBump.repeat.set(4.5, 4.5);

  // 3. Warm Venetian Plaster Wall Texture (512 desktop / 256 mobile)
  const pSize = mobile ? 256 : 512;
  const pScale = pSize / 512;
  const plC = document.createElement('canvas');
  plC.width = pSize;
  plC.height = pSize;
  const plCtx = plC.getContext('2d');
  plCtx.scale(pScale, pScale);
  const plBC = document.createElement('canvas');
  plBC.width = pSize;
  plBC.height = pSize;
  const plBCtx = plBC.getContext('2d');
  plBCtx.scale(pScale, pScale);

  plCtx.fillStyle = '#ddd2c4';
  plCtx.fillRect(0, 0, 512, 512);
  plBCtx.fillStyle = '#808080';
  plBCtx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < (mobile ? 95 : 160); i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    const rad = 24 + rand() * 78;
    const light = rand() > 0.48;
    const g = plCtx.createRadialGradient(x, y, 2, x, y, rad);
    g.addColorStop(0, light ? 'rgba(246, 238, 226, 0.08)' : 'rgba(170, 152, 134, 0.07)');
    g.addColorStop(1, 'rgba(220, 210, 198, 0)');
    plCtx.fillStyle = g;
    plCtx.beginPath();
    plCtx.arc(x, y, rad, 0, Math.PI * 2);
    plCtx.fill();

    const bg = plBCtx.createRadialGradient(x, y, 2, x, y, rad);
    bg.addColorStop(0, light ? 'rgba(148,148,148,0.12)' : 'rgba(112,112,112,0.12)');
    bg.addColorStop(1, 'rgba(128,128,128,0)');
    plBCtx.fillStyle = bg;
    plBCtx.beginPath();
    plBCtx.arc(x, y, rad, 0, Math.PI * 2);
    plBCtx.fill();
  }
  for (let i = 0; i < (mobile ? 1200 : 2400); i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    plCtx.fillStyle = rand() > 0.5 ? 'rgba(255,250,242,0.06)' : 'rgba(128,112,96,0.05)';
    plCtx.fillRect(x, y, 2, 2);
  }
  const plasterMap = new THREE.CanvasTexture(plC);
  plasterMap.wrapS = THREE.RepeatWrapping;
  plasterMap.wrapT = THREE.RepeatWrapping;
  plasterMap.repeat.set(2.4, 1.4);
  plasterMap.anisotropy = mobile ? 2 : 4;
  plasterMap.colorSpace = THREE.SRGBColorSpace;

  const plasterBump = new THREE.CanvasTexture(plBC);
  plasterBump.wrapS = THREE.RepeatWrapping;
  plasterBump.wrapT = THREE.RepeatWrapping;
  plasterBump.repeat.set(2.4, 1.4);

  // 4. Woven Bouclé Area Rug (512 desktop / 256 mobile)
  const rSize = mobile ? 256 : 512;
  const rScale = rSize / 512;
  const rugC = document.createElement('canvas');
  rugC.width = rSize;
  rugC.height = rSize;
  const rugCtx = rugC.getContext('2d');
  rugCtx.scale(rScale, rScale);
  rugCtx.fillStyle = '#a89282';
  rugCtx.fillRect(0, 0, 512, 512);

  for (let y = 0; y < 512; y += 4) {
    for (let x = 0; x < 512; x += 6) {
      const alt = ((x + y) % 12 === 0);
      const jitter = (rand() - 0.5) * 18;
      const r = Math.min(255, Math.max(0, Math.round((alt ? 176 : 158) + jitter)));
      const g = Math.min(255, Math.max(0, Math.round((alt ? 155 : 138) + jitter * 0.85)));
      const b = Math.min(255, Math.max(0, Math.round((alt ? 138 : 122) + jitter * 0.75)));
      rugCtx.fillStyle = `rgb(${r},${g},${b})`;
      rugCtx.fillRect(x, y, 5, 3);
    }
  }
  rugCtx.strokeStyle = 'rgba(244, 234, 218, 0.52)';
  rugCtx.lineWidth = 14;
  rugCtx.strokeRect(24, 24, 464, 464);
  rugCtx.strokeStyle = 'rgba(154, 72, 68, 0.42)';
  rugCtx.lineWidth = 5;
  rugCtx.strokeRect(42, 42, 428, 428);
  rugCtx.strokeStyle = 'rgba(242, 230, 214, 0.20)';
  rugCtx.lineWidth = 3;
  for (let gy = 96; gy <= 416; gy += 64) {
    for (let gx = 96; gx <= 416; gx += 64) {
      rugCtx.beginPath();
      rugCtx.moveTo(gx, gy - 18);
      rugCtx.lineTo(gx + 18, gy);
      rugCtx.lineTo(gx, gy + 18);
      rugCtx.lineTo(gx - 18, gy);
      rugCtx.closePath();
      rugCtx.stroke();
    }
  }
  const rugMap = new THREE.CanvasTexture(rugC);
  rugMap.anisotropy = mobile ? 2 : 4;
  rugMap.colorSpace = THREE.SRGBColorSpace;

  // 5. Shared Micro-Detail & Woven Linen Bump Map (256 desktop / 128 mobile)
  const dSize = mobile ? 128 : 256;
  const detC = document.createElement('canvas');
  detC.width = dSize;
  detC.height = dSize;
  const dCtx = detC.getContext('2d');
  const imgData = dCtx.createImageData(dSize, dSize);
  const d = imgData.data;
  for (let y = 0; y < dSize; y++) {
    for (let x = 0; x < dSize; x++) {
      const n = (rand() - 0.5) * 38;
      const weave = (Math.sin(x * 0.65) * Math.sin(y * 0.65)) * 22;
      const v = Math.max(0, Math.min(255, Math.round(132 + n + weave)));
      const idx = (y * dSize + x) * 4;
      d[idx] = v;
      d[idx + 1] = v;
      d[idx + 2] = v;
      d[idx + 3] = 255;
    }
  }
  dCtx.putImageData(imgData, 0, 0);
  const microDetailBump = new THREE.CanvasTexture(detC);
  microDetailBump.wrapS = THREE.RepeatWrapping;
  microDetailBump.wrapT = THREE.RepeatWrapping;
  microDetailBump.repeat.set(4, 4);

  return {
    woodMap,
    woodBump,
    floorMap,
    floorBump,
    plasterMap,
    plasterBump,
    rugMap,
    microDetailBump,
  };
}

/**
 * Painterly Museum-Matted Gallery Posters (256x340 each)
 */
export function createGalleryPosterTexture(variant) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 340;
  const ctx = c.getContext('2d');

  // Cream gallery mat border
  ctx.fillStyle = '#f5eee3';
  ctx.fillRect(0, 0, 256, 340);

  // Inner artwork recess
  const pad = 22;
  const aw = 256 - pad * 2;
  const ah = 340 - pad * 2;
  ctx.save();
  ctx.beginPath();
  ctx.rect(pad, pad, aw, ah);
  ctx.clip();

  if (variant === 0) {
    // Twilight Kyoto silhouette + glowing lantern moon
    const g = ctx.createLinearGradient(0, pad, 0, pad + ah);
    g.addColorStop(0, '#1e1933');
    g.addColorStop(0.55, '#683b56');
    g.addColorStop(0.85, '#c97a66');
    g.addColorStop(1, '#f0b688');
    ctx.fillStyle = g;
    ctx.fillRect(pad, pad, aw, ah);

    ctx.fillStyle = '#fff0cc';
    ctx.beginPath();
    ctx.arc(154, 118, 34, 0, Math.PI * 2);
    ctx.fill();

    // Distant mountain silhouettes
    ctx.fillStyle = '#2d1f36';
    ctx.beginPath();
    ctx.moveTo(pad, pad + ah);
    ctx.lineTo(pad, 224);
    ctx.quadraticCurveTo(96, 178, 158, 212);
    ctx.quadraticCurveTo(205, 188, pad + aw, 206);
    ctx.lineTo(pad + aw, pad + ah);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#181122';
    ctx.beginPath();
    ctx.moveTo(pad, pad + ah);
    ctx.lineTo(pad, 254);
    ctx.quadraticCurveTo(132, 232, pad + aw, 252);
    ctx.lineTo(pad + aw, pad + ah);
    ctx.closePath();
    ctx.fill();
  } else if (variant === 1) {
    // Minimalist Botanical Terracotta & Sage Leaf Print
    ctx.fillStyle = '#f2e8da';
    ctx.fillRect(pad, pad, aw, ah);

    ctx.fillStyle = '#c85a4a';
    ctx.beginPath();
    ctx.arc(128, 134, 52, 0, Math.PI * 2);
    ctx.fill();

    // Organic curved stem + sage leaves
    ctx.strokeStyle = '#2e4a3b';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(116, 294);
    ctx.quadraticCurveTo(132, 198, 122, 92);
    ctx.stroke();

    ctx.fillStyle = '#3d634e';
    [
      [126, 228, -0.7, 32, 13],
      [124, 188, 0.72, 34, 13],
      [126, 150, -0.65, 30, 12],
      [124, 116, 0.65, 24, 10],
    ].forEach(([lx, ly, rot, rx, ry]) => {
      ctx.save();
      ctx.translate(lx, ly);
      ctx.rotate(rot);
      ctx.beginPath();
      ctx.ellipse(rx * 0.7, 0, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });
  } else {
    // Warm Coastal Golden Sunset Horizon
    const g = ctx.createLinearGradient(0, pad, 0, pad + ah);
    g.addColorStop(0, '#223352');
    g.addColorStop(0.45, '#be5c5c');
    g.addColorStop(0.76, '#f4b074');
    g.addColorStop(1, '#ffe0a6');
    ctx.fillStyle = g;
    ctx.fillRect(pad, pad, aw, ah);

    ctx.fillStyle = '#fff3d0';
    ctx.beginPath();
    ctx.arc(128, 184, 38, 0, Math.PI * 2);
    ctx.fill();

    // Sea horizon & shimmering reflection
    ctx.fillStyle = '#1f2b42';
    ctx.fillRect(pad, 212, aw, 106);
    ctx.fillStyle = 'rgba(255, 214, 146, 0.65)';
    for (let i = 0; i < 8; i++) {
      const w = 64 - i * 6;
      ctx.fillRect(128 - w * 0.5, 222 + i * 10, w, 3.5);
    }
  }
  ctx.restore();

  // Inner mat bevel line
  ctx.strokeStyle = 'rgba(72, 54, 42, 0.25)';
  ctx.lineWidth = 2;
  ctx.strokeRect(pad, pad, aw, ah);

  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = 4;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createNotebookTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 384;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#f6efe2';
  ctx.fillRect(0, 0, 512, 384);

  const spineGrad = ctx.createLinearGradient(232, 0, 280, 0);
  spineGrad.addColorStop(0, 'rgba(60, 42, 28, 0)');
  spineGrad.addColorStop(0.5, 'rgba(48, 32, 20, 0.26)');
  spineGrad.addColorStop(1, 'rgba(60, 42, 28, 0)');
  ctx.fillStyle = spineGrad;
  ctx.fillRect(232, 0, 48, 384);

  ctx.strokeStyle = 'rgba(128, 152, 182, 0.34)';
  ctx.lineWidth = 1;
  for (let y = 36; y < 356; y += 20) {
    ctx.beginPath();
    ctx.moveTo(22, y);
    ctx.lineTo(240, y);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(272, y);
    ctx.lineTo(490, y);
    ctx.stroke();
  }

  ctx.fillStyle = 'rgba(255, 236, 112, 0.56)';
  ctx.fillRect(40, 66, 134, 11);
  ctx.fillStyle = 'rgba(255, 165, 202, 0.48)';
  ctx.fillRect(40, 146, 118, 11);
  ctx.fillStyle = 'rgba(145, 238, 184, 0.48)';
  ctx.fillRect(290, 106, 152, 11);
  ctx.fillStyle = 'rgba(255, 236, 112, 0.45)';
  ctx.fillRect(290, 226, 128, 11);

  ctx.fillStyle = 'rgba(54, 44, 58, 0.52)';
  [70, 90, 110, 150, 170, 210, 250].forEach((y, idx) => {
    ctx.fillRect(42, y, 80 + ((idx * 37) % 90), 2.5);
    ctx.fillRect(292, y + 10, 72 + ((idx * 43) % 105), 2.5);
  });

  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = 4;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const _laptopScreenCache = {
  canvas: null,
  ctx: null,
  tex: null,
  lastSignature: '',
  isLite: false,
};

function _drawLaptopScreenCanvas(ctx, w, h, viewModel = null) {
  const vm = viewModel && typeof viewModel === 'object' ? viewModel : {};
  const scaleY = h / 320;
  ctx.save();
  ctx.scale(1, scaleY);

  const g = ctx.createLinearGradient(0, 0, w, 320);
  g.addColorStop(0, '#1b162a');
  g.addColorStop(1, '#2a1f38');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, 320);

  // Top bar + window dots
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  ctx.fillRect(0, 0, w, 28);
  ['#fb7185', '#fbbf24', '#34d399'].forEach((col, i) => {
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(18 + i * 16, 14, 4.5, 0, Math.PI * 2);
    ctx.fill();
  });

  // Finish anchor in top right
  const anchor = String(vm.finishAnchor || 'Study Desk • Offline');
  ctx.fillStyle = 'rgba(254, 243, 199, 0.72)';
  ctx.font = '600 12px -apple-system, Inter, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(anchor.slice(0, 28), w - 16, 18);
  ctx.textAlign = 'left';

  // Left column: Live Study Note title + up to 4 bullets
  const noteTitle = String(vm.title || 'Study Session').slice(0, 28);
  ctx.fillStyle = '#fae0c8';
  ctx.font = 'bold 19px -apple-system, Inter, sans-serif';
  ctx.fillText(noteTitle, 22, 66);

  const bullets = Array.isArray(vm.bullets) && vm.bullets.length > 0
    ? vm.bullets.slice(0, 4)
    : ['Double-tap laptop to edit notes', 'Pick a 15m, 25m, 50m, or Flow sprint'];
  ctx.font = '500 13px -apple-system, Inter, sans-serif';
  bullets.forEach((line, idx) => {
    const y = 102 + idx * 36;
    ctx.fillStyle = '#fb7185';
    ctx.beginPath();
    ctx.arc(28, y - 4, 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 242, 230, 0.86)';
    const trimmed = String(line || '').slice(0, 34);
    ctx.fillText(trimmed, 40, y);
  });

  // Right column: Focus Timer card
  const isBreak = vm.phase === 'break' || vm.phase === 'break_done';
  const isDone = vm.phase === 'awaiting_decision';
  ctx.fillStyle = isBreak
    ? 'rgba(16, 185, 129, 0.20)'
    : (isDone ? 'rgba(244, 63, 94, 0.28)' : 'rgba(245, 158, 11, 0.18)');
  ctx.fillRect(322, 46, 172, 146);
  ctx.strokeStyle = isBreak
    ? 'rgba(110, 231, 183, 0.48)'
    : (isDone ? 'rgba(253, 164, 175, 0.6)' : 'rgba(252, 211, 77, 0.45)');
  ctx.lineWidth = 1.5;
  ctx.strokeRect(322, 46, 172, 146);

  ctx.fillStyle = isBreak ? '#a7f3d0' : '#fde68a';
  ctx.font = '700 12px -apple-system, Inter, sans-serif';
  ctx.fillText(String(vm.phaseLabel || 'STUDY DESK').slice(0, 18), 336, 72);

  ctx.fillStyle = '#fffbeb';
  ctx.font = '800 24px -apple-system, Inter, monospace';
  ctx.fillText(String(vm.timerText || '25m READY').slice(0, 13), 336, 114);

  ctx.fillStyle = 'rgba(255, 238, 224, 0.78)';
  ctx.font = '500 11px -apple-system, Inter, sans-serif';
  ctx.fillText(String(vm.rhythmText || '0 sprints today · 0/7 days').slice(0, 24), 336, 150);

  // Subtle decorative progress track
  ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.fillRect(336, 168, 142, 6);
  ctx.fillStyle = isBreak ? '#34d399' : '#fb7185';
  ctx.fillRect(336, 168, vm.running ? 98 : 42, 6);

  // Footer note
  ctx.fillStyle = 'rgba(255, 224, 210, 0.50)';
  ctx.font = '500 11px -apple-system, Inter, sans-serif';
  ctx.fillText('Lo-Fi Study Desk • Offline Pomodoro & Notes', 22, 294);
  ctx.restore();
}

export function createLaptopScreenTexture({ isLite = false, viewModel = null } = {}) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = isLite ? 256 : 320;
  const ctx = c.getContext('2d');
  _drawLaptopScreenCanvas(ctx, c.width, c.height, viewModel);

  const tex = new THREE.CanvasTexture(c);
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;

  _laptopScreenCache.canvas = c;
  _laptopScreenCache.ctx = ctx;
  _laptopScreenCache.tex = tex;
  _laptopScreenCache.isLite = Boolean(isLite);
  _laptopScreenCache.lastSignature = `${Boolean(isLite)}|${viewModel?.signature || 'init'}`;
  return tex;
}

export function updateLaptopScreenTexture(viewModel = null, { isLite = null, force = false } = {}) {
  if (!_laptopScreenCache.tex || !_laptopScreenCache.canvas || !_laptopScreenCache.ctx) {
    return false;
  }
  const nextLite = typeof isLite === 'boolean' ? isLite : _laptopScreenCache.isLite;
  const sig = `${nextLite}|${viewModel?.signature || 'default'}`;
  if (!force && sig === _laptopScreenCache.lastSignature) {
    return false;
  }
  const targetH = nextLite ? 256 : 320;
  if (_laptopScreenCache.canvas.height !== targetH) {
    _laptopScreenCache.canvas.height = targetH;
  }
  _laptopScreenCache.isLite = nextLite;
  _laptopScreenCache.lastSignature = sig;
  _drawLaptopScreenCanvas(_laptopScreenCache.ctx, _laptopScreenCache.canvas.width, _laptopScreenCache.canvas.height, viewModel);
  _laptopScreenCache.tex.needsUpdate = true;
  return true;
}

export function createWallClockDialTexture({ brandLabel = 'ALICE • STUDIO' } = {}) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');
  const cx = 256;
  const cy = 256;
  const r = 242;

  const g = ctx.createRadialGradient(cx, cy - 32, 24, cx, cy, r);
  g.addColorStop(0, '#fffaf1');
  g.addColorStop(0.76, '#f6ecda');
  g.addColorStop(1, '#e0cbb0');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = 'rgba(138, 98, 62, 0.38)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(cx, cy, r - 18, 0, Math.PI * 2);
  ctx.stroke();

  for (let i = 0; i < 60; i++) {
    const a = (i / 60) * Math.PI * 2 - Math.PI / 2;
    const isHour = i % 5 === 0;
    const rOuter = r - 24;
    const rInner = isHour ? r - 50 : r - 36;
    ctx.strokeStyle = isHour ? '#2c201b' : 'rgba(68, 50, 42, 0.45)';
    ctx.lineWidth = isHour ? 7 : 2.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * rInner, cy + Math.sin(a) * rInner);
    ctx.lineTo(cx + Math.cos(a) * rOuter, cy + Math.sin(a) * rOuter);
    ctx.stroke();
  }

  ctx.fillStyle = '#2a1e1a';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let h = 1; h <= 12; h++) {
    const a = (h / 12) * Math.PI * 2 - Math.PI / 2;
    const isCardinal = h % 3 === 0;
    ctx.font = isCardinal ? 'bold 42px Georgia, serif' : '600 28px Inter, system-ui, sans-serif';
    const nr = r - 84;
    ctx.fillText(String(h), cx + Math.cos(a) * nr, cy + Math.sin(a) * nr + 2);
  }

  ctx.fillStyle = 'rgba(138, 66, 74, 0.72)';
  ctx.font = '600 18px Inter, system-ui, sans-serif';
  ctx.fillText(brandLabel, cx, cy + 78);

  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = 4;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createLiveWallCalendar({
  formatClockDisplay = _defaultFormatClockDisplay,
  getScheduleItemForDate = _defaultGetScheduleItemForDate,
} = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 640;
  const ctx = canvas.getContext('2d');
  const texture = new THREE.CanvasTexture(canvas);
  texture.anisotropy = 4;
  texture.colorSpace = THREE.SRGBColorSpace;
  let lastRenderKey = '';

  function update(now = new Date(), force = false) {
    const fmt = formatClockDisplay(now);
    const item = getScheduleItemForDate(now);
    const renderKey = `${fmt.dateKey}|${item.slotId}`;
    if (!force && renderKey === lastRenderKey) return;
    lastRenderKey = renderKey;

    const w = 512;
    const h = 640;
    ctx.fillStyle = '#fbf4e8';
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = 'rgba(120, 92, 72, 0.25)';
    ctx.lineWidth = 6;
    ctx.strokeRect(10, 10, w - 20, h - 20);

    const hg = ctx.createLinearGradient(0, 0, w, 138);
    hg.addColorStop(0, '#9d2438');
    hg.addColorStop(1, '#c73a52');
    ctx.fillStyle = hg;
    ctx.fillRect(10, 10, w - 20, 128);

    ctx.fillStyle = '#2c1e1a';
    for (let i = 0; i < 5; i++) {
      ctx.beginPath();
      ctx.arc(86 + i * 85, 36, 10, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = '#fff8f2';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '700 44px Inter, system-ui, sans-serif';
    ctx.fillText(`${fmt.shortMonth} ${fmt.year}`, w / 2, 92);

    ctx.fillStyle = 'rgba(199, 58, 82, 0.10)';
    ctx.fillRect(28, 154, w - 56, 142);
    ctx.strokeStyle = 'rgba(199, 58, 82, 0.28)';
    ctx.lineWidth = 2;
    ctx.strokeRect(28, 154, w - 56, 142);

    ctx.fillStyle = '#a32c40';
    ctx.font = '700 28px Inter, system-ui, sans-serif';
    ctx.fillText(fmt.dayName.toUpperCase(), w / 2, 186);

    ctx.fillStyle = '#251a18';
    ctx.font = '800 84px Georgia, serif';
    ctx.fillText(String(fmt.dateNum), w / 2, 250);

    const year = now.getFullYear();
    const month = now.getMonth();
    const firstDow = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const dayLabels = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

    const gridLeft = 42;
    const colW = (w - 84) / 7;
    const headerY = 332;
    ctx.font = '700 22px Inter, system-ui, sans-serif';
    dayLabels.forEach((lbl, idx) => {
      ctx.fillStyle = idx === 0 || idx === 6 ? '#b8374d' : '#6c564a';
      ctx.fillText(lbl, gridLeft + colW * (idx + 0.5), headerY);
    });

    ctx.strokeStyle = 'rgba(120, 92, 72, 0.22)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(36, 352);
    ctx.lineTo(w - 36, 352);
    ctx.stroke();

    ctx.font = '600 24px Inter, system-ui, sans-serif';
    const rowH = 38;
    for (let d = 1; d <= daysInMonth; d++) {
      const cellIdx = firstDow + (d - 1);
      const col = cellIdx % 7;
      const row = Math.floor(cellIdx / 7);
      const cx = gridLeft + colW * (col + 0.5);
      const cy = 378 + row * rowH;

      if (d === fmt.dateNum) {
        ctx.fillStyle = '#c73a52';
        ctx.beginPath();
        ctx.arc(cx, cy, 18, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
      } else {
        ctx.fillStyle = (col === 0 || col === 6) ? '#9e3b4c' : '#352622';
      }
      ctx.fillText(String(d), cx, cy + 1);
    }

    ctx.fillStyle = 'rgba(110, 82, 66, 0.78)';
    ctx.font = '600 19px Inter, system-ui, sans-serif';
    const footerVibe = (item.vibe || '').split('•')[0].trim();
    ctx.fillText(`★ ${footerVibe || 'Study Day'}`, w / 2, h - 28);

    texture.needsUpdate = true;
  }

  update(new Date(), true);
  return { texture, update };
}

export function createRadioDialTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 112;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 256, 0);
  g.addColorStop(0, '#ffd494');
  g.addColorStop(0.5, '#ffe8b8');
  g.addColorStop(1, '#ffc478');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 112);

  // Frequency scale markings
  ctx.strokeStyle = 'rgba(70, 34, 16, 0.78)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(16, 56);
  ctx.lineTo(240, 56);
  ctx.stroke();
  for (let i = 0; i <= 20; i++) {
    const x = 20 + i * 10.8;
    const major = i % 5 === 0;
    ctx.beginPath();
    ctx.moveTo(x, major ? 34 : 44);
    ctx.lineTo(x, major ? 78 : 66);
    ctx.stroke();
  }
  ctx.fillStyle = '#522612';
  ctx.font = 'bold 16px monospace';
  ctx.fillText('88   94   101   108', 22, 25);
  ctx.fillText('FM • LO-FI', 86, 98);

  // Glowing crimson tuning needle
  ctx.fillStyle = '#d92838';
  ctx.fillRect(156, 26, 4, 62);

  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = 4;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createSoftRadialGlowTex(innerRgba = 'rgba(255, 224, 156, 1)', midRgba = 'rgba(255, 200, 120, 0.36)') {
  const c = document.createElement('canvas');
  c.width = 96;
  c.height = 96;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(48, 48, 1, 48, 48, 46);
  g.addColorStop(0, innerRgba);
  g.addColorStop(0.38, midRgba);
  g.addColorStop(1, 'rgba(255, 200, 120, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 96, 96);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createContactShadowTex() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 6, 64, 64, 60);
  g.addColorStop(0, 'rgba(8, 5, 10, 0.72)');
  g.addColorStop(0.55, 'rgba(8, 5, 10, 0.28)');
  g.addColorStop(1, 'rgba(8, 5, 10, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}
