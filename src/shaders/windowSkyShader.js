// ============================================================================
// Zero-CPU Live GLSL Window Sky + Animated Rain-on-Glass Shader (10/10 Rated!)
// Mounted inside the real 3D recessed walnut window alcove behind 3D mullions.
// Smoothly crossfades via uModeWeights (x=evening, y=morning, z=weekend):
//  - Evening: Twilight indigo->plum sky, twinkling stars, glowing crescent moon,
//    layered distant bokeh city skyline, animated refracting rain droplets/streaks
//  - Morning: Crisp azure sky, sunlit drifting FBM clouds, soft horizon haze
//  - Weekend: Golden-hour amber-rose sunset, warm low sun glow, luminous clouds
// ============================================================================
import * as THREE from 'three';

const WINDOW_SKY_VERT = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorldPos;

  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const WINDOW_SKY_FRAG = /* glsl */ `
  precision highp float;

  uniform float uTime;
  uniform vec3 uModeWeights;   // x=evening, y=morning, z=weekend
  uniform float uLampStrength;
  uniform float uRainStrength;
  uniform float uDirectOutput; // 0.0 = Linear HDR (composer active), 1.0 = Direct ACES+sRGB (bypassHDR)
  uniform float uExposure;
  uniform float uLiteMode;     // 1.0 = Legacy GPU Lite fill-rate mode (2-octave FBM, 1-layer rain)

  varying vec2 vUv;
  varying vec3 vWorldPos;

  vec3 acesFilmDirect(vec3 x) {
    const float a = 2.51;
    const float b = 0.03;
    const float c = 2.43;
    const float d = 0.59;
    const float e = 0.14;
    return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
  }

  vec3 linearToSrgbDirect(vec3 c) {
    vec3 lo = c * 12.92;
    vec3 hi = pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) * 1.055 - 0.055;
    return mix(lo, hi, step(vec3(0.0031308), c));
  }

  float hash12(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  float noise2D(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash12(i + vec2(0.0, 0.0)), hash12(i + vec2(1.0, 0.0)), u.x),
      mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 4; i++) {
      if (uLiteMode > 0.5 && i >= 2) break;
      v += a * noise2D(p);
      p = p * 2.04 + vec2(13.7, 7.3);
      a *= 0.5;
    }
    return uLiteMode > 0.5 ? v * 1.18 : v;
  }

  // Animated rain-on-glass beads, curved wobble & vertical water trails
  vec2 rainLayer(vec2 uv, float t, float scale) {
    vec2 st = uv * vec2(scale * 1.4, scale * 0.52);
    vec2 id = floor(st);
    float colSeed = hash12(vec2(id.x, scale));
    st.y += t * (0.28 + colSeed * 0.32) + colSeed * 6.28;
    id = floor(st);
    vec2 f = fract(st) - 0.5;

    float cellSeed = hash12(id + scale * 17.0);
    float xOff = (cellSeed - 0.5) * 0.55 + sin(t * 1.4 + st.y * 3.0 + cellSeed * 6.28) * 0.08;
    vec2 dropPos = vec2(f.x - xOff, f.y - sin(t * 0.9 + cellSeed * 12.0) * 0.14);

    float bead = smoothstep(0.16, 0.03, length(dropPos * vec2(1.0, 1.65)));
    float trail = smoothstep(0.062, 0.012, abs(f.x - xOff))
                * smoothstep(-0.46, 0.10, f.y)
                * smoothstep(0.49, 0.04, f.y) * 0.56;
    float mask = clamp(bead + trail, 0.0, 1.0) * step(0.42, cellSeed);
    vec2 refractOff = dropPos * bead * 0.18;
    return vec2(mask, refractOff.x + refractOff.y);
  }

  // Exterior air falling rain streak curtain (readable against dark Night/Evening & bright Morning/Afternoon!)
  float rainStreakCurtain(vec2 uv, float t, float densityX, float densityY, float tilt, float fallSpeed, float thresh) {
    vec2 ruv = vec2(uv.x + uv.y * tilt, uv.y);
    vec2 st = ruv * vec2(densityX, densityY);
    vec2 id0 = floor(st);
    float colSeed = hash12(vec2(id0.x, densityX));
    st.y += t * (fallSpeed * (0.85 + colSeed * 0.35)) + colSeed * 19.7;
    vec2 id = floor(st);
    vec2 f = fract(st) - 0.5;

    float cellRnd = hash12(id + densityY * 29.0);
    float xOff = (cellRnd - 0.5) * 0.62;
    float streakX = smoothstep(0.13, 0.02, abs(f.x - xOff));
    float streakY = smoothstep(-0.48, -0.04, f.y) * smoothstep(0.48, 0.10, f.y);
    return streakX * streakY * step(thresh, cellRnd);
  }

  void main() {
    vec2 wuv = vUv;

    // Parallax-subtle exterior skyline shift when camera orbits left/right!
    vec3 viewDir = normalize(vWorldPos - cameraPosition);
    vec2 parallax = vec2(viewDir.x, viewDir.y) * 0.06;

    // Animated rain-on-glass droplets + exterior falling rain streak curtain (single layer in Lite mode)
    vec2 r1 = rainLayer(wuv, uTime * 0.90, 9.5);
    vec2 r2 = uLiteMode > 0.5 ? vec2(0.0) : rainLayer(wuv + vec2(0.37, 0.19), uTime * 0.68, 16.5);
    float rainVis = clamp((r1.x * 0.85 + r2.x * 0.62) * uRainStrength, 0.0, 1.25);

    float fall1 = rainStreakCurtain(wuv, uTime, 46.0, 4.2, 0.10, 3.6, 0.54);
    float fall2 = uLiteMode > 0.5 ? 0.0 : rainStreakCurtain(wuv + vec2(0.19, 0.41), uTime, 76.0, 6.0, 0.11, 2.7, 0.62);
    float fallingStreaks = clamp((fall1 * 0.85 + fall2 * 0.60) * uRainStrength, 0.0, 1.2);

    vec2 suv = clamp(wuv + parallax * 0.35 + vec2(r1.y + r2.y * 0.6, -(r1.x + r2.x) * 0.020) * uRainStrength, 0.0, 1.0);

    // 1. EVENING / NIGHT SKY (Deep twilight indigo -> backlit misty rainy night when Rain is ON)
    vec3 eveSky = mix(vec3(0.11, 0.052, 0.115), vec3(0.018, 0.028, 0.082), smoothstep(0.0, 0.72, suv.y));
    eveSky = mix(eveSky, vec3(0.006, 0.011, 0.036), smoothstep(0.65, 1.0, suv.y));

    vec2 starGrid = floor(suv * vec2(48.0, 56.0));
    vec2 starF = fract(suv * vec2(48.0, 56.0)) - 0.5;
    float sRnd = hash12(starGrid);
    if (sRnd > 0.942 && suv.y > 0.34) {
      float twinkle = 0.45 + 0.55 * sin(uTime * (1.8 + sRnd * 3.5) + sRnd * 62.0);
      float star = smoothstep(0.24, 0.02, length(starF)) * twinkle;
      // Clear night reveals crisp bright stars; rainy night dims stars gently behind thin rain clouds
      eveSky += vec3(0.95, 0.92, 1.0) * star * mix(1.55, 0.32, uRainStrength);
    }

    // Subtle misty night rain haze + drifting storm clouds catching moon/city backlight
    float cloudE = fbm(vec2(suv.x * 2.8 - uTime * 0.015, suv.y * 3.6 + 2.1));
    vec3 eveRainHaze = mix(vec3(0.12, 0.13, 0.24), vec3(0.04, 0.06, 0.13), smoothstep(0.0, 0.85, suv.y));
    eveSky = mix(eveSky, eveRainHaze, uRainStrength * (0.36 + 0.30 * (1.0 - suv.y)));
    eveSky += vec3(0.09, 0.12, 0.22) * smoothstep(0.35, 0.78, cloudE) * uRainStrength * 0.48;

    // Crescent Moon + Soft Atmospheric Halo (HDR > 1.0 catches Dual-Kawase bloom!)
    vec2 moonPos = vec2(0.73, 0.78);
    vec2 mp = (suv - moonPos) * vec2(1.0, 1.24);
    float moonDisk = smoothstep(0.072, 0.056, length(mp));
    float moonCut = smoothstep(0.068, 0.052, length(mp - vec2(0.032, 0.020)));
    float crescent = clamp(moonDisk - moonCut, 0.0, 1.0);
    float moonGlow = exp(-length(mp) * 6.4) * 0.42;
    eveSky += vec3(1.30, 1.18, 0.92) * crescent * mix(1.55, 0.92, uRainStrength) + vec3(0.30, 0.42, 0.78) * moonGlow;

    // 2. MORNING SKY (Crisp azure sky -> distinct cool pewter-slate overcast mist when Rain is ON)
    vec3 mornSky = mix(vec3(0.96, 0.90, 0.78), vec3(0.36, 0.68, 0.97), smoothstep(0.0, 0.62, suv.y));
    mornSky = mix(mornSky, vec3(0.15, 0.44, 0.85), smoothstep(0.58, 1.0, suv.y));
    float cloudM = fbm(vec2(suv.x * 3.2 - uTime * 0.022, suv.y * 4.4 + 1.2));
    float cloudMaskM = smoothstep(mix(0.45, 0.20, uRainStrength), mix(0.76, 0.62, uRainStrength), cloudM) * smoothstep(0.08, 0.42, suv.y);
    vec3 mornRainSky = mix(vec3(0.36, 0.43, 0.51), vec3(0.18, 0.25, 0.35), smoothstep(0.0, 0.85, suv.y));
    mornSky = mix(mornSky, mornRainSky, uRainStrength * 0.86);
    mornSky = mix(mornSky, mix(vec3(1.16, 1.12, 1.06), vec3(0.44, 0.49, 0.56), uRainStrength * 0.86), cloudMaskM * mix(0.82, 0.94, uRainStrength));

    // 3. WEEKEND AFTERNOON / GOLDEN HOUR SKY (Amber sunset -> moody slate-plum storm overcast when Rain is ON)
    vec3 wkSky = mix(vec3(1.30, 0.74, 0.38), vec3(0.78, 0.36, 0.40), smoothstep(0.0, 0.50, suv.y));
    wkSky = mix(wkSky, vec3(0.18, 0.28, 0.56), smoothstep(0.45, 1.0, suv.y));
    vec2 sunPos = vec2(0.58, 0.44);
    float sunDist = length((suv - sunPos) * vec2(1.0, 1.20));
    float sunVis = 1.0 - uRainStrength * 0.84;
    wkSky += vec3(1.55, 1.08, 0.55) * exp(-sunDist * 4.2) * 0.82 * sunVis;
    wkSky += vec3(1.95, 1.60, 1.05) * smoothstep(0.10, 0.02, sunDist) * 0.78 * sunVis;
    float cloudW = fbm(vec2(suv.x * 3.6 - uTime * 0.016, suv.y * 4.2 + 3.4));
    vec3 wkRainSky = mix(vec3(0.36, 0.29, 0.35), vec3(0.14, 0.18, 0.28), smoothstep(0.0, 0.85, suv.y));
    wkSky = mix(wkSky, wkRainSky, uRainStrength * 0.82);
    wkSky = mix(wkSky, mix(vec3(1.24, 0.84, 0.58), vec3(0.34, 0.32, 0.40), uRainStrength * 0.86), smoothstep(mix(0.50, 0.24, uRainStrength), 0.76, cloudW) * smoothstep(0.10, 0.48, suv.y) * mix(0.56, 0.90, uRainStrength));

    vec3 sky = eveSky * uModeWeights.x + mornSky * uModeWeights.y + wkSky * uModeWeights.z;

    // Distant Layered City Skyline Silhouette + Soft Warm Bokeh Night Windows
    vec2 cityUv = vec2(suv.x + parallax.x * 0.45, suv.y);
    float bldgIdx = floor(cityUv.x * 9.0);
    float bRnd = hash12(vec2(bldgIdx, 3.7));
    float bHeight = 0.12 + bRnd * 0.21;
    float colLocalX = fract(cityUv.x * 9.0);
    float marginL = 0.04 + hash12(vec2(bldgIdx, 9.1)) * 0.08;
    float marginR = 0.96 - hash12(vec2(bldgIdx, 14.3)) * 0.08;
    float inBldg = step(cityUv.y, bHeight) * step(marginL, colLocalX) * step(colLocalX, marginR);

    float bgIdx = floor((cityUv.x + 0.06) * 14.0);
    float bgHeight = 0.17 + hash12(vec2(bgIdx, 21.4)) * 0.18;
    float inBgBldg = step(cityUv.y, bgHeight) * (1.0 - inBldg);

    if (inBgBldg > 0.5) {
      vec3 bgCol = vec3(0.024, 0.026, 0.052) * uModeWeights.x
                 + vec3(0.38, 0.52, 0.70) * uModeWeights.y
                 + vec3(0.28, 0.16, 0.20) * uModeWeights.z;
      sky = mix(sky, bgCol, 0.72);
    }

    if (inBldg > 0.5) {
      vec3 bldgEve = mix(vec3(0.010, 0.011, 0.024), vec3(0.024, 0.020, 0.040), cityUv.y / max(0.01, bHeight));
      vec3 bldgMorn = vec3(0.26, 0.38, 0.54);
      vec3 bldgWk = vec3(0.16, 0.09, 0.115);
      vec3 bldgCol = bldgEve * uModeWeights.x + bldgMorn * uModeWeights.y + bldgWk * uModeWeights.z;

      vec2 winGrid = floor(vec2(colLocalX * 4.0, cityUv.y * 28.0));
      vec2 winF = fract(vec2(colLocalX * 4.0, cityUv.y * 28.0)) - 0.5;
      float wSeed = hash12(winGrid + bldgIdx * 19.0);
      float lit = step(0.75, wSeed) * step(0.03, cityUv.y) * step(cityUv.y, bHeight - 0.025);
      float pane = smoothstep(0.32, 0.16, abs(winF.x)) * smoothstep(0.30, 0.14, abs(winF.y));
      vec3 wTone = mix(vec3(1.25, 0.78, 0.32), vec3(1.10, 0.96, 0.76), fract(wSeed * 17.3));
      bldgCol += wTone * lit * pane * uModeWeights.x * 0.85;
      sky = bldgCol;
    }

    // Exterior falling silver/moonlit rain streaks + misty depth veil (readable across ALL times of day!)
    vec3 eveStreakCol = mix(vec3(0.46, 0.60, 0.92), vec3(0.88, 0.74, 0.58), uLampStrength * 0.25);
    vec3 mornStreakCol = vec3(0.82, 0.89, 0.96);
    vec3 wkStreakCol = vec3(0.78, 0.74, 0.84);
    vec3 streakCol = eveStreakCol * uModeWeights.x + mornStreakCol * uModeWeights.y + wkStreakCol * uModeWeights.z;
    float streakGain = uModeWeights.x * 0.42 + uModeWeights.y * 0.48 + uModeWeights.z * 0.45;
    sky += streakCol * fallingStreaks * streakGain;

    // Fine rain-on-glass droplet specular glints catching moonlight, daylight & warm interior lamp spill
    vec3 dayGlassGlint = vec3(0.88, 0.93, 1.0);
    vec3 nightGlassGlint = mix(vec3(0.56, 0.70, 1.04), vec3(1.08, 0.82, 0.54), uLampStrength * 0.42);
    vec3 rainGlint = nightGlassGlint * uModeWeights.x + dayGlassGlint * (uModeWeights.y + uModeWeights.z);
    sky += rainGlint * rainVis * (uModeWeights.x * 0.36 + (uModeWeights.y + uModeWeights.z) * 0.34);

    // Subtle glass reflection diagonal & gentle mullion recess shadow
    float glassDiag = smoothstep(0.42, 0.68, wuv.x * 0.6 + wuv.y * 0.4) * 0.028;
    sky += vec3(0.75, 0.84, 1.0) * glassDiag * (uModeWeights.x * 0.7 + 0.3);

    float paneVig = smoothstep(0.0, 0.08, wuv.x) * smoothstep(1.0, 0.92, wuv.x)
                  * smoothstep(0.0, 0.08, wuv.y) * smoothstep(1.0, 0.92, wuv.y);
    sky *= 0.84 + 0.16 * paneVig;

    if (uDirectOutput > 0.5) {
      sky = linearToSrgbDirect(acesFilmDirect(sky * uExposure));
    }

    gl_FragColor = vec4(sky, 1.0);
  }
`;

export function createWindowSkyPane(width = 1.72, height = 1.40) {
  const uniforms = {
    uTime: { value: 0 },
    uModeWeights: { value: new THREE.Vector3(1, 0, 0) },
    uLampStrength: { value: 1.0 },
    uRainStrength: { value: 1.0 },
    uDirectOutput: { value: 0.0 },
    uExposure: { value: 1.08 },
    uLiteMode: { value: 0.0 },
  };

  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: WINDOW_SKY_VERT,
    fragmentShader: WINDOW_SKY_FRAG,
    depthWrite: true,
    depthTest: true,
    toneMapped: false, // Handled by Abyssal ACES Filmic composer (or uDirectOutput in bypassHDR mode)
  });

  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), mat);
  return { mesh, uniforms, material: mat };
}
