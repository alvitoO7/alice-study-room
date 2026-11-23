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

// 2. STATELESS GPU MUG STEAM (Faint rim-safe idle wisps + soft billowing pre-Abyssal tap puff!)
export function createGpuMugSteam(originPos) {
  const idleCount = 16;
  const puffCount = 8;
  const totalCount = idleCount + puffCount;
  const geo = new THREE.BufferGeometry();
  const seeds = new Float32Array(totalCount * 4);
  const positions = new Float32Array(totalCount * 3);

  for (let i = 0; i < totalCount; i++) {
    const isPuff = i >= idleCount;
    const idx = isPuff ? (i - idleCount) : i;
    const goldenAng = (i * 2.39996323) + (isPuff ? 0.6 : 0.0);
    const radFrac = Math.sqrt((idx + 0.45) / (isPuff ? puffCount : idleCount));
    const maxRadius = isPuff ? 0.036 : 0.031; // Spread across the 0.042 ceramic mug tea opening
    seeds[i * 4] = isPuff ? (idx / puffCount) * 0.34 : i / idleCount;
    seeds[i * 4 + 1] = ((i * 73 + 19) % 100) / 100;
    seeds[i * 4 + 2] = 0.20 + (((i * 37) % 100) / 100) * 0.16;
    seeds[i * 4 + 3] = isPuff ? 1.0 : 0.0;
    positions[i * 3] = originPos.x + Math.cos(goldenAng) * radFrac * maxRadius;
    positions[i * 3 + 1] = originPos.y + (((i * 41) % 10) * 0.0012);
    positions[i * 3 + 2] = originPos.z + Math.sin(goldenAng) * radFrac * maxRadius;
  }

  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4));

  const uniforms = {
    uTime: { value: 0 },
    uPuffTime: { value: -100.0 },
    uBoost: { value: 0 },
    uPixelRatio: { value: 1 },
    uTint: { value: new THREE.Color(0xfff4ea) },
  };

  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      attribute vec4 aSeed;
      uniform float uTime;
      uniform float uPuffTime;
      uniform float uBoost;
      uniform float uPixelRatio;

      varying float vLife;
      varying float vCurl;
      varying float vIsPuff;
      varying float vActive;

      void main() {
        vIsPuff = aSeed.w;
        float angle = aSeed.y * 6.2831;

        if (vIsPuff > 0.5) {
          float age = uTime - uPuffTime - aSeed.x;
          float dur = 2.15;
          float p = age / dur;
          if (p < 0.0 || p >= 1.0) {
            vActive = 0.0;
            vLife = 0.0;
            vCurl = angle;
            gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
            gl_PointSize = 0.0;
            return;
          }
          vActive = 1.0;
          vLife = p;
          vCurl = angle;

          float spread = 0.014 + p * 0.056;
          float driftPhase = angle + sin(uTime * 0.45 + angle * 1.7) * 0.55;
          vec3 pos = position;
          pos.x += cos(driftPhase + p * 2.9 + uTime * 0.65) * spread;
          pos.z += sin(driftPhase + p * 2.4 - uTime * 0.52) * spread;
          // Strictly start above ceramic rim & expand softly across mug opening
          pos.y += 0.012 + p * 0.265;

          vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
          gl_Position = projectionMatrix * mvPos;
          float puffSize = (27.0 + p * 40.0);
          gl_PointSize = clamp((puffSize * uPixelRatio) / max(0.35, -mvPos.z), 4.0, 96.0);
          return;
        }

        vActive = 1.0;
        // Steady continuous phase prevents idle wisps from jittering on boost
        float life = fract(uTime * aSeed.z + aSeed.x);
        vLife = life;
        vCurl = angle;

        float spread = 0.011 + life * 0.036;
        float meander = sin(uTime * 0.42 + angle * 2.1) * 0.5;
        vec3 p = position;
        p.x += cos(angle + life * 3.4 + uTime * 0.78 + meander) * spread;
        p.z += sin(angle + life * 2.9 - uTime * 0.66 - meander) * spread;
        // Clear ceramic rim lip completely even with billboard sprite radius
        p.y += 0.014 + life * 0.175;

        vec4 mvPos = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mvPos;
        float baseSize = 15.0 + life * 22.0;
        gl_PointSize = clamp((baseSize * uPixelRatio) / max(0.35, -mvPos.z), 3.0, 64.0);
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform vec3 uTint;
      uniform float uBoost;
      varying float vLife;
      varying float vCurl;
      varying float vIsPuff;
      varying float vActive;

      void main() {
        if (vActive < 0.5) discard;
        vec2 uv = gl_PointCoord - 0.5;
        float r = length(uv);
        if (r > 0.5) discard;
        float ang = atan(uv.y, uv.x) + vCurl + vLife * 2.0;
        float wisp = 0.85 + 0.15 * sin(ang * 2.0);
        float soft = exp(-r * r * (vIsPuff > 0.5 ? 12.5 : 16.5)) * wisp;
        float env = sin(vLife * 3.14159) * (1.0 - vLife * 0.22);
        // Idle wisps stay subtle (0.030) and tap-puff billows softly (~0.215 peak) across full mug width
        float peakAlpha = vIsPuff > 0.5 ? 0.215 : (0.030 + uBoost * 0.024);
        float alpha = soft * env * peakAlpha;
        if (alpha < 0.003) discard;
        gl_FragColor = vec4(uTint, alpha);
      }
    `,
    transparent: true,
    depthTest: true,
    depthWrite: false,
    toneMapped: false,
  });

  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.renderOrder = 6;
  const triggerPuff = (atTime) => {
    uniforms.uPuffTime.value = Number.isFinite(atTime) ? atTime : uniforms.uTime.value;
  };
  return { points, uniforms, triggerPuff };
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
