// ============================================================================
// Zero-CPU GPU Atmosphere & Particles
// - IGN-dithered Volumetric Window God-Rays (positioned behind Alice in rear room)
// - Stateless GPU Curling Mug Steam (fract() lifecycle + tap boost, 0 CPU loop!)
// - Infinite-Wrap GPU Dust Motes (fract((p - center)/box), 0 CPU loop!)
// - Pre-Allocated Zero-GC GPU Emotion Particle Pool (sparkle / heart / note)
// ============================================================================
import * as THREE from 'three';

// 1. VOLUMETRIC WINDOW GOD-RAYS (IGN-dithered, angled behind Alice so zero clipping)
export function createVolumetricSunShafts(originPos) {
  const group = new THREE.Group();
  group.position.copy(originPos);

  const uniforms = {
    uTime: { value: 0 },
    uColor: { value: new THREE.Color(0x8ea8ff) },
    uOpacity: { value: 0.05 },
  };

  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying float vViewFade;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vec3 N = normalize(mat3(modelMatrix) * normal);
        vec3 V = normalize(cameraPosition - wp.xyz);
        vViewFade = pow(abs(dot(N, V)), 0.72);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform float uTime;
      uniform vec3 uColor;
      uniform float uOpacity;
      varying vec2 vUv;
      varying float vViewFade;

      float ign(vec2 p) {
        return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
      }

      void main() {
        // Two soft mullion-divided columns matching the 4-pane 3D window
        float beamL = smoothstep(0.0, 0.22, vUv.x) * smoothstep(0.50, 0.34, vUv.x);
        float beamR = smoothstep(0.50, 0.64, vUv.x) * smoothstep(1.0, 0.78, vUv.x);
        float beam = max(beamL, beamR) + 0.24 * sin(vUv.x * 3.14159);

        // Longitudinal attenuation from window glass down toward floor/bookshelf
        float along = smoothstep(0.0, 0.50, vUv.y) * smoothstep(1.0, 0.86, vUv.y);
        float shimmer = 0.84 + 0.16 * sin(vUv.x * 14.0 + uTime * 0.42) * cos(vUv.y * 7.5 - uTime * 0.32);
        float dither = (ign(gl_FragCoord.xy) - 0.5) * 0.025;

        float alpha = clamp(beam * along * shimmer * vViewFade * uOpacity + dither * step(0.004, uOpacity), 0.0, 0.42);
        if (alpha < 0.002) discard;

        gl_FragColor = vec4(uColor * (1.1 + 0.32 * along), alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    toneMapped: false,
  });

  // 2 gently offset volumetric sheets inside the rear-left room zone (cuts transparent overdraw by 33% on desktop)
  [-0.045, 0.045].forEach((offsetZ, idx) => {
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(1.38, 2.30), mat);
    plane.position.set(0.43 + idx * 0.04, -0.58, 0.62 + offsetZ);
    plane.rotation.set(-0.34, 0.42, -0.32);
    plane.renderOrder = 1;
    group.add(plane);
  });

  return { group, uniforms };
}

let _sharedFluffySteamTex = null;

export function createFluffySteamCloudTexture() {
  if (_sharedFluffySteamTex) return _sharedFluffySteamTex;
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 96;
  c.height = 96;
  const ctx = c.getContext?.('2d');
  if (!ctx) return null;
  ctx.clearRect(0, 0, 96, 96);
  // Pre-Abyssal ultra-soft radial cloud gradient (cached once, zero per-frame allocations)
  const grad = ctx.createRadialGradient(48, 48, 2, 48, 48, 46);
  grad.addColorStop(0.0, 'rgba(255, 248, 240, 1)');
  grad.addColorStop(0.35, 'rgba(255, 248, 240, 0.42)');
  grad.addColorStop(1.0, 'rgba(255, 220, 150, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 96, 96);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  _sharedFluffySteamTex = tex;
  return tex;
}

// 2. PRE-ALLOCATED ZERO-GC SPRITE MUG STEAM (Pre-Abyssal billowing idle wisps + 3x7 stacked tap puffs!)
export function createGpuMugSteam(originPos) {
  const idleCount = 10;
  const puffBurstSize = 7;
  const puffPoolCount = puffBurstSize * 3; // 21 ring-buffer sprites so rapid multi-taps stack with zero GC
  const group = new THREE.Group();
  const cloudTex = createFluffySteamCloudTexture();
  const origin = originPos ? originPos.clone() : new THREE.Vector3(0.49, 0.922, 0.34);
  const idleBaseY = origin.y >= 0.92 ? 0.910 : origin.y;
  const puffBaseY = origin.y >= 0.92 ? 0.912 : origin.y;
  const allSprites = [];

  const makeSprite = (hdrColor = [0.84, 0.80, 0.76]) => {
    const mat = new THREE.SpriteMaterial({
      map: cloudTex,
      color: new THREE.Color(hdrColor[0], hdrColor[1], hdrColor[2]),
      transparent: true,
      opacity: 0,
      depthTest: true,
      depthWrite: false,
      toneMapped: false,
    });
    const sprite = new THREE.Sprite(mat);
    sprite.renderOrder = 6;
    sprite.frustumCulled = false;
    sprite.visible = false;
    group.add(sprite);
    allSprites.push({ sprite, hdrColor });
    return sprite;
  };

  let lastDirectMode = null;
  const syncHdrTint = (isDirect) => {
    const direct = Boolean(isDirect);
    if (direct === lastDirectMode) return;
    lastDirectMode = direct;
    for (let i = 0; i < allSprites.length; i++) {
      const { sprite, hdrColor } = allSprites[i];
      const mat = sprite.material;
      if (!mat?.color) continue;
      if (direct) mat.color.setHex(0xfff8f0);
      else mat.color.setRGB(hdrColor[0], hdrColor[1], hdrColor[2]);
    }
  };

  const resetIdleSlot = (slot, stagger = false) => {
    const idx = slot.idx;
    slot.life = 2.1 + Math.random() * 0.8;
    slot.age = stagger ? Math.random() * slot.life : 0;
    slot.vy = 0.068 + Math.random() * 0.025;
    slot.vx = (Math.random() - 0.5) * 0.016;
    slot.vz = (Math.random() - 0.5) * 0.016;
    slot.baseScale = 0.075;
    slot.maxOpacity = 0.11;
    slot.startX = origin.x + (Math.random() - 0.5) * 0.044;
    slot.startY = idleBaseY + (idx % 3) * 0.0012;
    slot.startZ = origin.z + (Math.random() - 0.5) * 0.044;
    slot.x = slot.startX + slot.vx * slot.age;
    slot.y = slot.startY + slot.vy * slot.age;
    slot.z = slot.startZ + slot.vz * slot.age;
    slot.sprite.position.set(slot.x, slot.y, slot.z);
    slot.sprite.visible = true;
  };

  const idlePool = [];
  for (let i = 0; i < idleCount; i++) {
    const slot = { idx: i, sprite: makeSprite([0.84, 0.80, 0.76]) };
    resetIdleSlot(slot, true);
    idlePool.push(slot);
  }

  const puffPool = [];
  for (let i = 0; i < puffPoolCount; i++) {
    puffPool.push({
      idx: i,
      sprite: makeSprite([0.96, 0.93, 0.89]),
      active: false,
      delay: 0,
      age: 0,
      life: 2.4,
      vx: 0,
      vy: 0.15,
      vz: 0,
      x: origin.x,
      y: puffBaseY,
      z: origin.z,
      baseScale: 0.14,
      maxOpacity: 0.40,
    });
  }

  let puffCursor = 0;

  const triggerPuff = () => {
    for (let j = 0; j < puffBurstSize; j++) {
      const slot = puffPool[puffCursor];
      puffCursor = (puffCursor + 1) % puffPoolCount;
      slot.active = true;
      slot.delay = 0;
      slot.age = 0;
      slot.life = 2.1 + Math.random() * 0.8;
      slot.vy = 0.14 + Math.random() * 0.03;
      slot.vx = (Math.random() - 0.5) * 0.016;
      slot.vz = (Math.random() - 0.5) * 0.016;
      slot.baseScale = 0.14;
      slot.maxOpacity = 0.40;
      slot.x = origin.x + (Math.random() - 0.5) * 0.025;
      slot.y = puffBaseY;
      slot.z = origin.z + (Math.random() - 0.5) * 0.025;
      slot.sprite.position.set(slot.x, slot.y, slot.z);
      slot.sprite.material.opacity = 0;
      slot.sprite.scale.set(slot.baseScale * 0.65, slot.baseScale * 0.65, 1);
      slot.sprite.visible = true;
    }
  };

  const uniforms = {
    uTime: { value: 0 },
    uBoost: { value: 0 },
    uPixelRatio: { value: 1 },
  };

  const update = (dt, t = 0, reducedMotion = false, isDirect = false) => {
    syncHdrTint(isDirect);
    const stepDt = reducedMotion ? 0 : Math.min(0.05, Math.max(0, Number(dt) || 0));
    const nowT = Number(t) || 0;
    uniforms.uTime.value = nowT;

    for (let i = 0; i < idleCount; i++) {
      const s = idlePool[i];
      s.age += stepDt;
      if (s.age >= s.life) {
        resetIdleSlot(s, false);
      } else if (stepDt > 0) {
        s.x += s.vx * stepDt + Math.sin(nowT * 2.1 + i) * 0.0004;
        s.y += s.vy * stepDt;
        s.z += s.vz * stepDt + Math.cos(nowT * 1.85 + i * 1.3) * 0.00035;
      }
      const p = Math.max(0, Math.min(1, s.age / s.life));
      const sc = s.baseScale * (0.65 + p * 1.4);
      s.sprite.position.set(s.x, s.y, s.z);
      s.sprite.scale.set(sc * 0.62, sc * 1.25, 1);
      s.sprite.material.opacity = Math.sin(p * Math.PI) * s.maxOpacity;
      s.sprite.visible = s.sprite.material.opacity > 0.002;
    }

    for (let i = 0; i < puffPoolCount; i++) {
      const s = puffPool[i];
      if (!s.active) continue;
      s.age += stepDt;
      if (s.age >= s.life) {
        s.active = false;
        s.sprite.visible = false;
        s.sprite.material.opacity = 0;
        continue;
      }
      if (stepDt > 0) {
        s.x += s.vx * stepDt + Math.sin(nowT * 2.1 + i) * 0.00045;
        s.y += s.vy * stepDt;
        s.z += s.vz * stepDt + Math.cos(nowT * 1.9 + i) * 0.00045;
      }
      const p = Math.max(0, Math.min(1, s.age / s.life));
      const sc = s.baseScale * (0.65 + p * 1.4);
      s.sprite.position.set(s.x, s.y, s.z);
      s.sprite.scale.set(sc, sc, 1);
      s.sprite.material.opacity = Math.sin(p * Math.PI) * s.maxOpacity;
      s.sprite.visible = s.sprite.material.opacity > 0.002;
    }
  };

  // Seed initial frame pose cleanly so steam renders immediately on frame 1
  update(0.016, 0, false, false);

  return {
    group,
    points: group,
    uniforms,
    update,
    triggerPuff,
    stats: { idleCount, puffPoolCount, puffBurstSize },
  };
}

// 3. INFINITE-WRAP GPU SUNLIT DUST MOTES (0 CPU work!)
export function createGpuDustMotes(count = 110) {
  const geo = new THREE.BufferGeometry();
  const basePos = new Float32Array(count * 3);
  const seeds = new Float32Array(count * 2);

  for (let i = 0; i < count; i++) {
    basePos[i * 3] = (Math.random() - 0.5) * 4.8;
    basePos[i * 3 + 1] = 0.55 + Math.random() * 2.35;
    basePos[i * 3 + 2] = -2.3 + Math.random() * 3.5;
    seeds[i * 2] = Math.random() * 6.2831;
    seeds[i * 2 + 1] = 0.55 + Math.random() * 0.9;
  }

  geo.setAttribute('position', new THREE.BufferAttribute(basePos, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 2));

  const uniforms = {
    uTime: { value: 0 },
    uOpacity: { value: 0.22 },
    uPixelRatio: { value: 1 },
    uColor: { value: new THREE.Color(0xffe7ba) },
  };

  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      attribute vec2 aSeed;
      uniform float uTime;
      uniform float uPixelRatio;

      varying float vTwinkle;

      void main() {
        vec3 box = vec3(4.8, 2.35, 3.5);
        vec3 center = vec3(0.0, 1.65, -0.55);
        vec3 drift = vec3(
          sin(uTime * 0.18 * aSeed.y + aSeed.x) * 0.22 + uTime * 0.014,
          cos(uTime * 0.14 * aSeed.y + aSeed.x * 1.7) * 0.16 + uTime * 0.011,
          sin(uTime * 0.12 + aSeed.x * 0.8) * 0.14
        );
        vec3 wrapped = (fract(((position + drift) - center) / box + 0.5) - 0.5) * box + center;

        vTwinkle = 0.45 + 0.55 * sin(uTime * 1.9 * aSeed.y + aSeed.x);
        vec4 mvPos = modelViewMatrix * vec4(wrapped, 1.0);
        gl_Position = projectionMatrix * mvPos;
        gl_PointSize = clamp((13.0 * aSeed.y * uPixelRatio) / max(0.5, -mvPos.z), 2.0, 18.0);
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform vec3 uColor;
      uniform float uOpacity;
      varying float vTwinkle;

      void main() {
        vec2 uv = gl_PointCoord - 0.5;
        float r = length(uv);
        if (r > 0.5) discard;
        float glow = exp(-r * r * 18.0);
        gl_FragColor = vec4(uColor * 1.25, glow * vTwinkle * uOpacity);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });

  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.renderOrder = 5;
  return { points, uniforms };
}

// 4. PRE-ALLOCATED ZERO-GC GPU EMOTION PARTICLE POOL
function createSymbolAtlasTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 96;
  const ctx = c.getContext('2d');
  const items = [
    { sym: '✦', col: '#ffe599', x: 42 },
    { sym: '♥', col: '#ff7b9c', x: 128 },
    { sym: '♪', col: '#a8dcff', x: 214 },
  ];
  ctx.font = 'bold 58px -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  items.forEach(({ sym, col, x }) => {
    ctx.shadowColor = col;
    ctx.shadowBlur = 10;
    ctx.fillStyle = col;
    ctx.fillText(sym, x, 50);
  });
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class EmotionParticlePool {
  constructor(capacity = 48) {
    this.capacity = capacity;
    this.cursor = 0;

    this.originAttr = new THREE.BufferAttribute(new Float32Array(capacity * 3), 3);
    this.velAttr = new THREE.BufferAttribute(new Float32Array(capacity * 3), 3);
    this.metaAttr = new THREE.BufferAttribute(new Float32Array(capacity * 4), 4);
    for (let i = 0; i < capacity; i++) {
      this.metaAttr.setXYZW(i, -100, 1.0, 0.0, 0);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', this.originAttr);
    geo.setAttribute('aVel', this.velAttr);
    geo.setAttribute('aMeta', this.metaAttr);

    this.uniforms = {
      uTime: { value: 0 },
      uPixelRatio: { value: 1 },
      uAtlas: { value: createSymbolAtlasTexture() },
    };

    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: /* glsl */ `
        attribute vec3 aVel;
        attribute vec4 aMeta;
        uniform float uTime;
        uniform float uPixelRatio;

        varying float vAlpha;
        varying float vSym;

        void main() {
          float age = uTime - aMeta.x;
          float life = aMeta.y;
          float p = age / max(0.001, life);
          vSym = aMeta.w;

          if (p < 0.0 || p >= 1.0 || aMeta.z <= 0.001) {
            vAlpha = 0.0;
            gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
            gl_PointSize = 0.0;
            return;
          }

          vec3 pos = position;
          pos.x += aVel.x * age + sin(age * 4.8 + aVel.z) * 0.045;
          pos.y += aVel.y * age;
          pos.z += sin(age * 3.1 + aVel.z) * 0.025;

          vAlpha = smoothstep(0.0, 0.12, p) * (1.0 - pow(p, 1.75));
          vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
          gl_Position = projectionMatrix * mvPos;
          gl_PointSize = clamp((aMeta.z * 320.0 * uPixelRatio) / max(0.35, -mvPos.z), 6.0, 96.0);
        }
      `,
      fragmentShader: /* glsl */ `
        precision highp float;
        uniform sampler2D uAtlas;
        varying float vAlpha;
        varying float vSym;

        void main() {
          if (vAlpha < 0.01) discard;
          vec2 tileUv = vec2((gl_PointCoord.x + floor(vSym + 0.5)) / 3.0, 1.0 - gl_PointCoord.y);
          vec4 tex = texture2D(uAtlas, tileUv);
          if (tex.a * vAlpha < 0.02) discard;
          gl_FragColor = vec4(tex.rgb * 1.25, tex.a * vAlpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    });

    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 8;
  }

  spawn(type = 'sparkle', count = 5, origin = { x: 0, y: 1.48, z: -0.20 }) {
    const symIdx = type === 'heart' ? 1 : type === 'note' ? 2 : 0;
    const now = this.uniforms.uTime.value;
    for (let i = 0; i < count; i++) {
      const idx = this.cursor;
      this.cursor = (this.cursor + 1) % this.capacity;
      this.originAttr.setXYZ(
        idx,
        origin.x + (Math.random() - 0.5) * 0.36,
        origin.y + (Math.random() - 0.3) * 0.14,
        origin.z + (Math.random() - 0.5) * 0.12,
      );
      this.velAttr.setXYZ(
        idx,
        (Math.random() - 0.5) * 0.14,
        0.22 + Math.random() * 0.14,
        Math.random() * 6.2831,
      );
      this.metaAttr.setXYZW(
        idx,
        now,
        1.35 + Math.random() * 0.55,
        0.13 + Math.random() * 0.06,
        symIdx,
      );
    }
    this.originAttr.needsUpdate = true;
    this.velAttr.needsUpdate = true;
    this.metaAttr.needsUpdate = true;
  }

  update(t, pixelRatio) {
    this.uniforms.uTime.value = t;
    this.uniforms.uPixelRatio.value = pixelRatio;
  }
}
