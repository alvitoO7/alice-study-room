import * as THREE from 'three';
import { getScheduleItemForDate, formatClockDisplay } from '../character/aliceCatalog.js';
import { state } from '../character/statePersistence.js';

// =========================================================================
// 7. PROCEDURAL ROOM TEXTURES & DYNAMIC TIME-OF-DAY SKY
// =========================================================================
export function createWoodTexture(baseHex, grainHex, rx = 2, ry = 2) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = baseHex; ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 90; i++) {
    ctx.fillStyle = grainHex;
    ctx.globalAlpha = 0.05 + Math.random() * 0.12;
    ctx.fillRect(0, Math.random() * 256, 256, 1 + Math.random() * 3);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(rx, ry); tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createNotebookTexture() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#f8f3e8'; ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = 'rgba(130, 158, 185, 0.35)';
  for (let y = 26; y < 240; y += 14) { ctx.beginPath(); ctx.moveTo(14, y); ctx.lineTo(242, y); ctx.stroke(); }
  ctx.fillStyle = 'rgba(255, 240, 120, 0.55)'; ctx.fillRect(34, 46, 110, 8);
  ctx.fillStyle = 'rgba(255, 165, 200, 0.48)'; ctx.fillRect(34, 98, 92, 8);
  ctx.fillStyle = 'rgba(145, 240, 185, 0.48)'; ctx.fillRect(34, 152, 122, 8);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createLaptopTexture() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 160;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#201c30'; ctx.fillRect(0, 0, 256, 160);
  ctx.fillStyle = 'rgba(255,255,255,0.08)'; ctx.fillRect(0, 0, 256, 14);
  ctx.fillStyle = '#f8d5b8'; ctx.font = 'bold 10px Inter, sans-serif';
  ctx.fillText('Study Notes • Ch. 7', 16, 36);
  ctx.fillStyle = 'rgba(255,240,230,0.55)';
  for (let i = 0; i < 6; i++) ctx.fillRect(16, 48 + i * 14, 70 + (i * 29) % 60, 4);
  ctx.fillStyle = 'rgba(232,92,114,0.28)'; ctx.fillRect(164, 24, 78, 56);
  ctx.fillStyle = '#ffcad4'; ctx.fillText('Lo-Fi Mix', 172, 42);
  ctx.fillStyle = '#ff8598'; ctx.fillRect(172, 56, 46, 4);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createPosterTexture(v) {
  const c = document.createElement('canvas'); c.width = 128; c.height = 170;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, 170);
  if (v === 0) { g.addColorStop(0, '#2a2236'); g.addColorStop(0.65, '#694058'); g.addColorStop(1, '#d98c72'); }
  else if (v === 1) { g.addColorStop(0, '#f2e8da'); g.addColorStop(1, '#e8dac8'); }
  else { g.addColorStop(0, '#1f2c44'); g.addColorStop(0.6, '#c8605e'); g.addColorStop(1, '#f4b97c'); }
  ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 170);
  ctx.fillStyle = v === 1 ? '#c44949' : '#ffe8be';
  ctx.beginPath(); ctx.arc(64, 74, 24, 0, Math.PI * 2); ctx.fill();
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createWallClockDialTexture() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 512;
  const ctx = c.getContext('2d');
  const cx = 256, cy = 256, r = 242;

  // Warm cream analog clock dial with soft vintage radial vignette
  const g = ctx.createRadialGradient(cx, cy - 32, 24, cx, cy, r);
  g.addColorStop(0, '#fffaf1');
  g.addColorStop(0.76, '#f6ecda');
  g.addColorStop(1, '#e2cfb4');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();

  // Subtle brass inner accent circle
  ctx.strokeStyle = 'rgba(138, 98, 62, 0.35)';
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(cx, cy, r - 18, 0, Math.PI * 2); ctx.stroke();

  // 60 minute ticks & 12 bold hour ticks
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

  // Crisp hour numerals (1..12)
  ctx.fillStyle = '#2a1e1a';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let h = 1; h <= 12; h++) {
    const a = (h / 12) * Math.PI * 2 - Math.PI / 2;
    const isCardinal = h % 3 === 0;
    ctx.font = isCardinal ? 'bold 42px Georgia, serif' : '600 28px Inter, sans-serif';
    const nr = r - 84;
    ctx.fillText(String(h), cx + Math.cos(a) * nr, cy + Math.sin(a) * nr + 2);
  }

  // Vintage signature
  ctx.fillStyle = 'rgba(138, 66, 74, 0.72)';
  ctx.font = '600 18px Inter, sans-serif';
  ctx.fillText('ALICE • STUDIO', cx, cy + 78);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export const wallCalendarCanvas = document.createElement('canvas');
wallCalendarCanvas.width = 512;
wallCalendarCanvas.height = 640;
export const wallCalendarCtx = wallCalendarCanvas.getContext('2d');
export const wallCalendarTexture = new THREE.CanvasTexture(wallCalendarCanvas);
wallCalendarTexture.colorSpace = THREE.SRGBColorSpace;
let lastCalendarRenderKey = '';

export function updateWallCalendarTexture(now = new Date(), force = false) {
  const fmt = formatClockDisplay(now);
  const item = getScheduleItemForDate(now);
  const renderKey = `${fmt.dateKey}|${item.slotId}`;
  if (!force && renderKey === lastCalendarRenderKey) return;
  lastCalendarRenderKey = renderKey;

  const ctx = wallCalendarCtx;
  const w = 512, h = 640;

  // Warm ivory paper background
  ctx.fillStyle = '#fbf4e8';
  ctx.fillRect(0, 0, w, h);

  // Subtle paper border
  ctx.strokeStyle = 'rgba(120, 92, 72, 0.25)';
  ctx.lineWidth = 6;
  ctx.strokeRect(10, 10, w - 20, h - 20);

  // Deep rose-crimson header bar (Month + Year)
  const hg = ctx.createLinearGradient(0, 0, w, 138);
  hg.addColorStop(0, '#9d2438');
  hg.addColorStop(1, '#c73a52');
  ctx.fillStyle = hg;
  ctx.fillRect(10, 10, w - 20, 128);

  // Spiral binding punch holes along top header
  ctx.fillStyle = '#2c1e1a';
  for (let i = 0; i < 5; i++) {
    ctx.beginPath();
    ctx.arc(86 + i * 85, 36, 10, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.fillStyle = '#fff8f2';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 44px Inter, sans-serif';
  ctx.fillText(`${fmt.shortMonth} ${fmt.year}`, w / 2, 92);

  // Featured Today Hero Banner (Day of Week + Huge Date Number)
  ctx.fillStyle = 'rgba(199, 58, 82, 0.10)';
  ctx.fillRect(28, 154, w - 56, 142);
  ctx.strokeStyle = 'rgba(199, 58, 82, 0.28)';
  ctx.lineWidth = 2;
  ctx.strokeRect(28, 154, w - 56, 142);

  ctx.fillStyle = '#a32c40';
  ctx.font = '700 28px Inter, sans-serif';
  ctx.fillText(fmt.dayName.toUpperCase(), w / 2, 186);

  ctx.fillStyle = '#251a18';
  ctx.font = '800 84px Georgia, serif';
  ctx.fillText(String(fmt.dateNum), w / 2, 250);

  // Mini Monthly Calendar Grid with Today Circled
  const year = now.getFullYear();
  const month = now.getMonth();
  const firstDow = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const dayLabels = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

  const gridLeft = 42;
  const colW = (w - 84) / 7;
  const headerY = 332;
  ctx.font = '700 22px Inter, sans-serif';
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

  ctx.font = '600 24px Inter, sans-serif';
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

  // Bottom footer note showing Alice's active vibe
  ctx.fillStyle = 'rgba(110, 82, 66, 0.78)';
  ctx.font = '600 19px Inter, sans-serif';
  const footerVibe = (item.vibe || '').split('•')[0].trim();
  ctx.fillText(`★ ${footerVibe || 'Study Day'}`, w / 2, h - 28);

  wallCalendarTexture.needsUpdate = true;
}

export function createGlowTex(colorStr = 'rgba(255, 220, 150, 1)') {
  const c = document.createElement('canvas'); c.width = 96; c.height = 96;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(48, 48, 2, 48, 48, 46);
  g.addColorStop(0, colorStr);
  g.addColorStop(0.35, colorStr.replace(', 1)', ', 0.42)'));
  g.addColorStop(1, 'rgba(255, 220, 150, 0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 96, 96);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createSunShaftTexture() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 256;
  const ctx = c.getContext('2d');
  // Soft vertical & horizontal feathered sunbeam fading cleanly to 0 alpha on all 4 edges
  const img = ctx.createImageData(256, 256);
  const d = img.data;
  for (let y = 0; y < 256; y++) {
    const ny = y / 255; // 0 = top (near window), 1 = bottom (floor)
    const vFade = Math.sin(Math.min(1, ny / 0.18) * (Math.PI / 2)) * Math.pow(Math.max(0, 1 - ny), 1.35);
    for (let x = 0; x < 256; x++) {
      const nx = (x / 255) * 2 - 1; // -1..+1
      const hFade = Math.pow(Math.max(0, Math.cos(nx * Math.PI * 0.5)), 2.2);
      // Subtle soft light-shaft bands (window mullion shimmer)
      const rays = 0.78 + 0.22 * Math.cos(nx * Math.PI * 3.0);
      const a = Math.max(0, Math.min(1, vFade * hFade * rays));
      const idx = (y * 256 + x) * 4;
      d[idx] = 255;
      d[idx + 1] = 248;
      d[idx + 2] = 232;
      d[idx + 3] = Math.round(a * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createShadowTex() {
  const c = document.createElement('canvas'); c.width = 128; c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 6, 64, 64, 60);
  g.addColorStop(0, 'rgba(6,4,8,0.72)'); g.addColorStop(0.6, 'rgba(6,4,8,0.28)'); g.addColorStop(1, 'rgba(6,4,8,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

export function createParticleSymbolTex(symbol, color) {
  const c = document.createElement('canvas'); c.width = 96; c.height = 96;
  const ctx = c.getContext('2d');
  ctx.font = 'bold 64px Inter, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.shadowColor = color; ctx.shadowBlur = 10; ctx.fillStyle = color;
  ctx.fillText(symbol, 48, 52);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Dynamic Window Sky Canvas
export const skyCanvas = document.createElement('canvas'); skyCanvas.width = 256; skyCanvas.height = 256;
export const skyCtx = skyCanvas.getContext('2d');
export const skyTexture = new THREE.CanvasTexture(skyCanvas); skyTexture.colorSpace = THREE.SRGBColorSpace;
export const skyStars = Array.from({ length: 48 }, () => ({ x: Math.random() * 256, y: Math.random() * 160, r: 0.6 + Math.random() * 1.2, p: Math.random() * 6.28 }));
export const skyClouds = Array.from({ length: 5 }, (_, i) => ({ x: i * 62, y: 38 + (i % 3) * 32, w: 46 + (i % 2) * 20, s: 3 + i }));

export function updateWindowSky(t) {
  const ctx = skyCtx;
  ctx.clearRect(0, 0, 256, 256);
  if (state.mode === 'evening') {
    const g = ctx.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, '#090c1c'); g.addColorStop(0.6, '#191d3a'); g.addColorStop(1, '#412b3d');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 256, 256);
    skyStars.forEach((s) => {
      ctx.fillStyle = `rgba(255,248,232,${(0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * 1.7 + s.p))).toFixed(2)})`;
      ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2); ctx.fill();
    });
    ctx.fillStyle = '#fff3d4'; ctx.beginPath(); ctx.arc(192, 56, 14, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#0e1227'; ctx.beginPath(); ctx.arc(198, 52, 12, 0, Math.PI * 2); ctx.fill();
  } else if (state.mode === 'morning') {
    const g = ctx.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, '#5ea9f0'); g.addColorStop(0.65, '#a8d7fc'); g.addColorStop(1, '#fff3dc');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 256, 256);
    skyClouds.forEach((cl) => {
      const cx = ((cl.x + t * cl.s) % 310) - 30;
      ctx.fillStyle = 'rgba(255,255,255,0.82)';
      ctx.beginPath(); ctx.ellipse(cx, cl.y, cl.w * 0.5, 11, 0, 0, Math.PI * 2); ctx.fill();
    });
  } else {
    const g = ctx.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, '#5a78b5'); g.addColorStop(0.45, '#c88c90'); g.addColorStop(0.8, '#f4b07e'); g.addColorStop(1, '#ffe0a3');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 256, 256);
    const sg = ctx.createRadialGradient(144, 132, 8, 144, 132, 68);
    sg.addColorStop(0, 'rgba(255,246,210,0.95)'); sg.addColorStop(1, 'rgba(255,196,128,0)');
    ctx.fillStyle = sg; ctx.fillRect(0, 0, 256, 256);
  }
  // Subtle night/day city silhouette
  ctx.fillStyle = state.mode === 'evening' ? '#121120' : state.mode === 'morning' ? 'rgba(118,156,192,0.42)' : 'rgba(95,62,74,0.52)';
  for (let i = 0; i < 10; i++) {
    const bh = 38 + ((i * 29) % 52);
    ctx.fillRect(i * 26, 256 - bh, 22, bh);
    if (state.mode === 'evening') {
      ctx.fillStyle = 'rgba(255,212,135,0.8)';
      ctx.fillRect(i * 26 + 5, 256 - bh + 10, 4, 5);
      ctx.fillRect(i * 26 + 13, 256 - bh + 22, 4, 5);
      ctx.fillStyle = '#121120';
    }
  }
  skyTexture.needsUpdate = true;
}
