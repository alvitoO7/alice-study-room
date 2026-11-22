import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import {
  state,
  appHooks,
  markActiveInteraction,
  isPortraitViewport,
  isSideBySideLandscape,
  isCompactLandscape,
  getLandscapeSheetWidthPx,
} from '../character/statePersistence.js';
import { createStarterPortrait } from '../character/portraitPipeline.js';
import {
  createWoodTexture,
  createNotebookTexture,
  createLaptopTexture,
  createPosterTexture,
  createWallClockDialTexture,
  wallCalendarTexture,
  updateWallCalendarTexture,
  createGlowTex,
  createSunShaftTexture,
  createShadowTex,
  createParticleSymbolTex,
  skyTexture,
  updateWindowSky,
} from './proceduralTextures.js';

// =========================================================================
// 8. THREE.JS SCENE, RESPONSIVE MOBILE FRAMING & 2.5D ALICE BILLBOARD
// =========================================================================
export const container = document.getElementById('canvas-container');
let scene, camera, renderer, controls;
export const interactables = [];
export const raycaster = new THREE.Raycaster();

let ambientLight, hemiLight, sunLight, deskSpotLight, deskBulbMesh, deskLampGlowSprite;
let laptopScreenLight, windowFillLight, radioDialMat, radioGlowLight;
let fairyBulbs = [];
let fairyLightPoint, sunShaftMesh, dustMotes;
let steamParticles = [];
let emotionParticles = [];

// Physical 3D Paired Wall Clock & Wall Calendar Station
let wallTimeStationGroup, wallClockGroup, wallClockHourPivot, wallClockMinutePivot, wallClockSecondPivot;
let wallCalendarGroup;

export function updateWallClockHands(now = new Date()) {
  if (!wallClockHourPivot || !wallClockMinutePivot || !wallClockSecondPivot) return;
  const secs = now.getSeconds() + (state.reducedMotion ? 0 : now.getMilliseconds() / 1000);
  const mins = now.getMinutes() + secs / 60;
  const hrs = (now.getHours() % 12) + mins / 60;
  // Clockwise rotation around +Z is negative Z-angle
  wallClockSecondPivot.rotation.z = -(secs / 60) * Math.PI * 2;
  wallClockMinutePivot.rotation.z = -(mins / 60) * Math.PI * 2;
  wallClockHourPivot.rotation.z = -(hrs / 12) * Math.PI * 2;
}

// 2.5D Alice Dual-Layer Crossfade Billboard
let alicePivotGroup, aliceMotionGroup;
let alicePortraitMesh, alicePortraitMat;
let alicePrevMesh, alicePrevMat;
let aliceRimHalo;

export const camAnim = {
  active: false,
  startPos: new THREE.Vector3(),
  endPos: new THREE.Vector3(),
  startTarget: new THREE.Vector3(),
  endTarget: new THREE.Vector3(),
  startFov: 50,
  endFov: 50,
  progress: 1,
};

export function syncLayoutOrientationClass() {
  const sideBySide = isSideBySideLandscape();
  const compactLandscape = isCompactLandscape();
  if (document.body && document.body.classList) {
    document.body.classList.toggle('landscape-side', sideBySide);
    document.body.classList.toggle('landscape-mobile', compactLandscape);
    document.body.classList.toggle('sheet-open', Boolean(state.activeSheet));
    document.body.classList.toggle(
      'chat-expanded-open',
      sideBySide && state.activeSheet === 'chat' && Boolean(state.chatExpanded)
    );
  }
  return sideBySide;
}

/**
 * Computes responsive camera pose for portrait mobile (9:16) and side-by-side
 * landscape (PC desktop, tablet landscape, and compact mobile landscape).
 */
export function getResponsiveCameraPreset(presetName, sheetOpen = !!state.activeSheet) {
  const mobile = isPortraitViewport();
  const sideBySide = isSideBySideLandscape();

  if (sideBySide) {
    const compact = isCompactLandscape();
    const winW = Math.max(1, window.innerWidth);
    const aspect = winW / Math.max(1, window.innerHeight);
    const sheetRatio = getLandscapeSheetWidthPx() / winW;
    const computeShiftX = (dist, fovDeg, weight = 0.90) => {
      if (!sheetOpen || presetName === 'selfie') return 0;
      const halfH = dist * Math.tan((fovDeg * Math.PI) / 360);
      return sheetRatio * weight * (halfH * aspect);
    };

    if (presetName === 'closeup') {
      const fov = compact ? 42 : 38;
      const zPos = compact ? 1.05 : 0.94;
      const shiftX = computeShiftX(zPos + 0.25, fov, 0.90);
      return {
        pos: new THREE.Vector3(0.03 + shiftX, compact ? 1.34 : 1.35, zPos),
        target: new THREE.Vector3(shiftX, 1.24, -0.25),
        fov,
      };
    }
    if (presetName === 'overview') {
      const shiftX = sheetOpen ? Math.max(0.32, Math.min(0.68, sheetRatio * 1.25)) : 0;
      return {
        pos: new THREE.Vector3((compact ? -1.85 : -1.92) + shiftX * 0.72, 2.02, compact ? 2.38 : 2.28),
        target: new THREE.Vector3(0.15 + shiftX, compact ? 1.08 : 1.05, -0.74),
        fov: 48,
      };
    }
    if (presetName === 'selfie') {
      return {
        pos: new THREE.Vector3(0.10, 1.36, compact ? 0.88 : 0.72),
        target: new THREE.Vector3(0.0, 1.22, -0.25),
        fov: compact ? 46 : 45,
      };
    }
    // Default: 'desk' in landscape (PC, tablet, or mobile)
    const fov = compact ? 44 : 42;
    const zPos = compact ? 1.82 : 1.76;
    const shiftX = computeShiftX(zPos + 0.22, fov, 0.88);
    return {
      pos: new THREE.Vector3(0.04 + shiftX, compact ? 1.36 : 1.38, zPos),
      target: new THREE.Vector3(shiftX, compact ? 1.19 : 1.16, -0.22),
      fov,
    };
  }

  const sheetShiftY = (sheetOpen && presetName !== 'selfie') ? (mobile ? -0.34 : -0.14) : 0;
  const sheetBackZ = (sheetOpen && presetName !== 'selfie' && mobile) ? 0.16 : 0;

  if (presetName === 'closeup') {
    return {
      pos: new THREE.Vector3(0.03, mobile ? 1.38 : 1.35, (mobile ? 1.24 : 0.94) + sheetBackZ),
      target: new THREE.Vector3(0.0, (mobile ? 1.22 : 1.24) + sheetShiftY, -0.25),
      fov: mobile ? 50 : 38,
    };
  }
  if (presetName === 'overview') {
    return {
      pos: new THREE.Vector3(mobile ? -1.85 : -1.92, mobile ? 2.15 : 2.02, (mobile ? 2.75 : 2.28) + sheetBackZ),
      target: new THREE.Vector3(0.15, 1.05 + sheetShiftY, -0.75),
      fov: mobile ? 56 : 48,
    };
  }
  if (presetName === 'selfie') {
    return {
      pos: new THREE.Vector3(0.10, 1.36, mobile ? 1.08 : 0.72),
      target: new THREE.Vector3(0.0, 1.22, -0.25),
      fov: mobile ? 50 : 45,
    };
  }
  // Default: 'desk'
  return {
    pos: new THREE.Vector3(0.04, mobile ? 1.42 : 1.38, (mobile ? 2.18 : 1.76) + sheetBackZ),
    target: new THREE.Vector3(0.0, (mobile ? 1.15 : 1.16) + sheetShiftY, -0.22),
    fov: mobile ? 54 : 42,
  };
}

export function transitionCamera(presetName = state.cameraPreset, immediate = false) {
  markActiveInteraction();
  state.cameraPreset = presetName;
  const p = getResponsiveCameraPreset(presetName, !!state.activeSheet);

  if (immediate || state.reducedMotion) {
    camera.position.copy(p.pos);
    controls.target.copy(p.target);
    camera.fov = p.fov;
    camera.updateProjectionMatrix();
    controls.update();
    camAnim.active = false;
  } else {
    camAnim.active = true;
    camAnim.progress = 0;
    camAnim.startPos.copy(camera.position);
    camAnim.endPos.copy(p.pos);
    camAnim.startTarget.copy(controls.target);
    camAnim.endTarget.copy(p.target);
    camAnim.startFov = camera.fov;
    camAnim.endFov = p.fov;
  }

  document.querySelectorAll('.cam-btn').forEach((b) => {
    const active = b.dataset.cam === presetName;
    b.classList.toggle('active', active);
    b.classList.toggle('text-amber-100/80', !active);
  });
}

export function initThree() {
  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x100c14);
  scene.fog = new THREE.FogExp2(0x130e17, 0.08);

  camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.08, 28);

  renderer = new THREE.WebGLRenderer({
    antialias: true,
    preserveDrawingBuffer: false,
    powerPreference: 'high-performance',
  });
  renderer.setSize(window.innerWidth, window.innerHeight);
  // Cap DPR at 1.75 for crisp mobile visuals without overheating / GPU OOM
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  // All shadow-casting props (desktop, mug) and sunLight position are static — bake shadow map once
  renderer.shadowMap.autoUpdate = false;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  container.appendChild(renderer.domElement);

  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.07;
  controls.enablePan = false;
  controls.minDistance = 0.78;
  controls.maxDistance = 3.55;
  controls.minPolarAngle = Math.PI * 0.22;
  controls.maxPolarAngle = Math.PI * 0.56;
  controls.minAzimuthAngle = -Math.PI * 0.42;
  controls.maxAzimuthAngle = Math.PI * 0.42;
  controls.touches = {
    ONE: THREE.TOUCH.ROTATE,
    TWO: THREE.TOUCH.DOLLY_PAN,
  };
  controls.addEventListener('start', () => {
    camAnim.active = false;
    markActiveInteraction();
  });
  controls.addEventListener('change', markActiveInteraction);

  setupLights();
  buildRoomEnvironment();
  buildDeskAndProps();
  buildAlice25DBillboard();
  buildAtmosphericParticles();

  renderer.shadowMap.needsUpdate = true;

  transitionCamera(state.cameraPreset || 'desk', true);
  appHooks.applyAtmosphereMode?.(state.mode || 'evening', { silent: true, resetLights: false });
}

export function setupLights() {
  ambientLight = new THREE.AmbientLight(0x4a3d5c, 0.58);
  scene.add(ambientLight);

  hemiLight = new THREE.HemisphereLight(0x6b6090, 0x2a1f1d, 0.54);
  scene.add(hemiLight);

  sunLight = new THREE.DirectionalLight(0x90a8ff, 0.65);
  sunLight.position.set(-2.4, 2.5, -3.2);
  sunLight.target.position.set(0.2, 0.8, 0.1);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.width = 1024;
  sunLight.shadow.mapSize.height = 1024;
  sunLight.shadow.camera.near = 0.5;
  sunLight.shadow.camera.far = 10;
  sunLight.shadow.camera.left = -3;
  sunLight.shadow.camera.right = 3;
  sunLight.shadow.camera.top = 3;
  sunLight.shadow.camera.bottom = -2;
  sunLight.shadow.bias = -0.001;
  scene.add(sunLight);
  scene.add(sunLight.target);

  windowFillLight = new THREE.PointLight(0x4c5ca8, 0.65, 5.5);
  windowFillLight.position.set(-1.75, 1.75, -2.1);
  scene.add(windowFillLight);

  // Warm desk lamp light (no 6-pass cubemap shadow on mobile GPUs)
  deskSpotLight = new THREE.PointLight(0xffb463, 2.85, 4.6, 1.4);
  deskSpotLight.position.set(-0.56, 1.24, 0.22);
  scene.add(deskSpotLight);

  laptopScreenLight = new THREE.PointLight(0x9cb8ff, 0.48, 1.8);
  laptopScreenLight.position.set(-0.38, 0.96, 0.34);
  scene.add(laptopScreenLight);

  fairyLightPoint = new THREE.PointLight(0xffc978, 1.15, 4.2, 1.6);
  fairyLightPoint.position.set(1.0, 2.15, -2.25);
  scene.add(fairyLightPoint);
}

export function registerInteractable(obj, id) {
  obj.traverse((c) => { if (c.isMesh) c.userData.interactableId = id; });
  interactables.push(obj);
}

export function buildRoomEnvironment() {
  const floorTex = createWoodTexture('#5c4130', '#3a261a', 5, 5);
  const wallMat = new THREE.MeshStandardMaterial({ color: 0xd9cfc4, roughness: 0.92 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x4b3527, roughness: 0.72 });

  const floor = new THREE.Mesh(new THREE.PlaneGeometry(6.6, 6.4), new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.78 }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true;
  scene.add(floor);

  const rug = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.015, 2.2), new THREE.MeshStandardMaterial({ color: 0x8f776a, roughness: 0.96 }));
  rug.position.set(0.3, 0.008, -0.45); rug.receiveShadow = true;
  scene.add(rug);

  const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(6.6, 6.4), new THREE.MeshStandardMaterial({ color: 0xe2dbd2, roughness: 0.95 }));
  ceiling.rotation.x = Math.PI / 2; ceiling.position.y = 3.2;
  scene.add(ceiling);

  // Back wall segments around window
  const bw1 = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 3.2), wallMat); bw1.position.set(1.2, 1.6, -2.7); bw1.receiveShadow = true; scene.add(bw1);
  const bw2 = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 3.2), wallMat); bw2.position.set(-2.95, 1.6, -2.7); scene.add(bw2);
  const bw3 = new THREE.Mesh(new THREE.PlaneGeometry(1.65, 0.92), wallMat); bw3.position.set(-1.72, 2.76, -2.7); scene.add(bw3);
  const bw4 = new THREE.Mesh(new THREE.PlaneGeometry(1.65, 1.0), wallMat); bw4.position.set(-1.72, 0.5, -2.7); bw4.receiveShadow = true; scene.add(bw4);

  const lw = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 3.2), wallMat); lw.rotation.y = Math.PI / 2; lw.position.set(-3.2, 1.6, 0.4); scene.add(lw);
  const rw = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 3.2), wallMat); rw.rotation.y = -Math.PI / 2; rw.position.set(3.2, 1.6, 0.4); scene.add(rw);

  // Window Sky Backdrop & Frame
  const sky = new THREE.Mesh(new THREE.PlaneGeometry(1.85, 1.55), new THREE.MeshBasicMaterial({ map: skyTexture }));
  sky.position.set(-1.72, 1.65, -2.84);
  scene.add(sky);

  const wg = new THREE.Group(); wg.position.set(-1.72, 1.65, -2.69);
  const tf = new THREE.Mesh(new THREE.BoxGeometry(1.74, 0.07, 0.14), trimMat); tf.position.y = 0.68;
  const bf = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.08, 0.22), trimMat); bf.position.set(0, -0.68, 0.04);
  const lf = new THREE.Mesh(new THREE.BoxGeometry(0.07, 1.38, 0.14), trimMat); lf.position.x = -0.83;
  const rf = new THREE.Mesh(new THREE.BoxGeometry(0.07, 1.38, 0.14), trimMat); rf.position.x = 0.83;
  const mv = new THREE.Mesh(new THREE.BoxGeometry(0.035, 1.32, 0.05), trimMat);
  const mh = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.035, 0.05), trimMat); mh.position.y = 0.12;
  wg.add(tf, bf, lf, rf, mv, mh);
  scene.add(wg);

  sunShaftMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(1.75, 2.75),
    new THREE.MeshBasicMaterial({
      map: createSunShaftTexture(),
      color: 0xffe4b5,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    })
  );
  sunShaftMesh.position.set(-1.35, 1.30, -1.72);
  sunShaftMesh.rotation.set(-0.55, 0.52, -0.22);
  scene.add(sunShaftMesh);

  // Cozy Bed Edge in Background
  const bed = new THREE.Group(); bed.position.set(1.85, 0, -1.78);
  const bedWood = new THREE.MeshStandardMaterial({ map: createWoodTexture('#725038', '#4d3422', 2, 2), roughness: 0.72 });
  const bBase = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.28, 1.9), bedWood); bBase.position.y = 0.2; bed.add(bBase);
  const bHead = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.82, 0.09), bedWood); bHead.position.set(0, 0.58, -0.92); bed.add(bHead);
  const mattr = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.22, 1.82), new THREE.MeshStandardMaterial({ color: 0xeae1d5, roughness: 0.92 })); mattr.position.y = 0.43; bed.add(mattr);
  const duvet = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.16, 1.34), new THREE.MeshStandardMaterial({ color: 0x9c8879, roughness: 0.94 })); duvet.position.set(0, 0.52, 0.26); bed.add(duvet);
  [-0.36, 0.36].forEach((px) => {
    const pil = new THREE.Mesh(new THREE.SphereGeometry(0.28, 16, 12), new THREE.MeshStandardMaterial({ color: 0xf4ede3, roughness: 0.92 }));
    pil.scale.set(1.2, 0.45, 0.76); pil.position.set(px, 0.62, -0.62); bed.add(pil);
  });
  scene.add(bed);

  // Bookshelf + Plant + Interactive Lo-Fi Radio
  const shelf = new THREE.Group(); shelf.position.set(-1.35, 0, -2.05); shelf.rotation.y = 0.22;
  const shelfMat = new THREE.MeshStandardMaterial({ map: createWoodTexture('#7b573d', '#543825', 2, 2), roughness: 0.72 });
  [-0.44, 0.44].forEach((sx) => {
    const s = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.1, 0.34), shelfMat); s.position.set(sx, 0.55, 0); shelf.add(s);
  });
  [0.08, 0.44, 0.78, 1.08].forEach((sy) => {
    const p = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.04, 0.35), shelfMat); p.position.set(0, sy, 0); shelf.add(p);
  });
  const bColors = [0x9e323c, 0x3b6352, 0x485f85, 0xd49a5a, 0x7a4e68, 0xd9cbb8];
  [0.46, 0.80].forEach((sy, r) => {
    let bx = -0.35;
    for (let i = 0; i < 7; i++) {
      const bw = 0.04 + (i % 2) * 0.014;
      const bh = 0.21 + ((i * 17 + r * 9) % 6) * 0.012;
      const bk = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, 0.22), new THREE.MeshStandardMaterial({ color: bColors[(i + r * 2) % bColors.length], roughness: 0.78 }));
      bk.position.set(bx + bw / 2, sy + bh / 2, 0.02); shelf.add(bk); bx += bw + 0.01;
    }
  });

  const radio = new THREE.Group(); radio.position.set(0.14, 1.21, 0.02);
  radio.add(new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.22, 0.18), new THREE.MeshStandardMaterial({ color: 0x5b3b29, roughness: 0.62 })));
  const grille = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.15, 0.015), new THREE.MeshStandardMaterial({ color: 0xd6c6ad, roughness: 0.9 }));
  grille.position.set(-0.065, 0, 0.09); radio.add(grille);
  radioDialMat = new THREE.MeshStandardMaterial({ color: 0xffd28e, emissive: 0xffa042, emissiveIntensity: 0.45, roughness: 0.3 });
  const dial = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.06, 0.015), radioDialMat);
  dial.position.set(0.10, 0.04, 0.09); radio.add(dial);
  radioGlowLight = new THREE.PointLight(0xffaa52, 0.0, 1.2); radioGlowLight.position.set(0.1, 0.04, 0.18); radio.add(radioGlowLight);
  shelf.add(radio);
  scene.add(shelf);
  registerInteractable(radio, 'radio');

  // Framed Wall Posters (classic decor layout, shifted slightly right to frame the Clock & Calendar)
  [
    { x: 0.42, y: 2.08, w: 0.42, h: 0.54, v: 1 },
    { x: 0.96, y: 1.86, w: 0.40, h: 0.52, v: 2 },
    { x: 1.48, y: 2.00, w: 0.44, h: 0.56, v: 0 },
  ].forEach((p) => {
    const fr = new THREE.Mesh(new THREE.BoxGeometry(p.w + 0.04, p.h + 0.04, 0.025), new THREE.MeshStandardMaterial({ color: 0x2a201c, roughness: 0.6 }));
    fr.position.set(p.x, p.y, -2.675); scene.add(fr);
    const art = new THREE.Mesh(new THREE.PlaneGeometry(p.w, p.h), new THREE.MeshStandardMaterial({ map: createPosterTexture(p.v), roughness: 0.75 }));
    art.position.set(p.x, p.y, -2.66); scene.add(art);
  });

  // Physical 3D Paired Wall Clock & Wall Calendar Station (Upper-Left Wall, spaced away from the window, Combined Interactable)
  wallTimeStationGroup = new THREE.Group();
  const clockWoodMat = new THREE.MeshStandardMaterial({ color: 0x4e3324, roughness: 0.55, metalness: 0.08 });
  const clockBrassMat = new THREE.MeshStandardMaterial({ color: 0xd4a96a, metalness: 0.68, roughness: 0.28 });

  // Compact 3D Wall Clock (spaced away from the window frame at x=-0.85)
  wallClockGroup = new THREE.Group();
  wallClockGroup.position.set(-0.52, 2.02, -2.65);

  const clockBody = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.152, 0.036, 32), clockWoodMat);
  clockBody.rotation.x = Math.PI / 2;
  wallClockGroup.add(clockBody);

  const clockRim = new THREE.Mesh(new THREE.TorusGeometry(0.133, 0.0085, 12, 36), clockBrassMat);
  clockRim.position.z = 0.017;
  wallClockGroup.add(clockRim);

  const clockDialTex = createWallClockDialTexture();
  const clockFace = new THREE.Mesh(
    new THREE.CircleGeometry(0.128, 36),
    new THREE.MeshStandardMaterial({
      map: clockDialTex,
      emissiveMap: clockDialTex,
      emissive: new THREE.Color(0xffe8cc),
      emissiveIntensity: 0.18,
      roughness: 0.68,
    })
  );
  clockFace.position.z = 0.020;
  wallClockGroup.add(clockFace);

  // Scaled Hour, Minute & Second Hand Pivots
  const darkHandMat = new THREE.MeshStandardMaterial({ color: 0x241915, roughness: 0.45, metalness: 0.25 });
  const secHandMat = new THREE.MeshStandardMaterial({ color: 0xc9384a, emissive: 0x6b1420, emissiveIntensity: 0.25, roughness: 0.35 });

  wallClockHourPivot = new THREE.Group();
  wallClockHourPivot.position.z = 0.025;
  const hourHand = new THREE.Mesh(new THREE.BoxGeometry(0.0095, 0.068, 0.004), darkHandMat);
  hourHand.position.y = 0.026;
  wallClockHourPivot.add(hourHand);
  wallClockGroup.add(wallClockHourPivot);

  wallClockMinutePivot = new THREE.Group();
  wallClockMinutePivot.position.z = 0.029;
  const minHand = new THREE.Mesh(new THREE.BoxGeometry(0.0072, 0.098, 0.004), darkHandMat);
  minHand.position.y = 0.039;
  wallClockMinutePivot.add(minHand);
  wallClockGroup.add(wallClockMinutePivot);

  wallClockSecondPivot = new THREE.Group();
  wallClockSecondPivot.position.z = 0.033;
  const secHand = new THREE.Mesh(new THREE.BoxGeometry(0.0036, 0.115, 0.003), secHandMat);
  secHand.position.y = 0.040;
  wallClockSecondPivot.add(secHand);
  wallClockGroup.add(wallClockSecondPivot);

  const centerPin = new THREE.Mesh(new THREE.CylinderGeometry(0.0085, 0.0085, 0.012, 16), clockBrassMat);
  centerPin.rotation.x = Math.PI / 2;
  centerPin.position.z = 0.035;
  wallClockGroup.add(centerPin);

  updateWallClockHands(new Date());
  wallTimeStationGroup.add(wallClockGroup);

  // Trim 3D Wall Calendar right beside the Clock (Live Date & Month Grid)
  wallCalendarGroup = new THREE.Group();
  wallCalendarGroup.position.set(-0.14, 1.95, -2.65);

  const calWoodMat = new THREE.MeshStandardMaterial({ color: 0x5d3e2c, roughness: 0.6 });
  const calTopBar = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.024, 0.024), calWoodMat);
  calTopBar.position.set(0, 0.208, 0.010);
  wallCalendarGroup.add(calTopBar);

  const calPin = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.016, 12), clockBrassMat);
  calPin.rotation.x = Math.PI / 2;
  calPin.position.set(0, 0.252, 0.007);
  wallCalendarGroup.add(calPin);

  // Subtle hanging cord
  [-0.062, 0.062].forEach((cx) => {
    const cord = new THREE.Mesh(new THREE.BoxGeometry(0.0045, 0.076, 0.0045), new THREE.MeshStandardMaterial({ color: 0x8f745c, roughness: 0.9 }));
    cord.position.set(cx * 0.55, 0.232, 0.004);
    cord.rotation.z = cx > 0 ? 0.72 : -0.72;
    wallCalendarGroup.add(cord);
  });

  // Spiral metal binding rings
  const ringMat = new THREE.MeshStandardMaterial({ color: 0x2c282b, metalness: 0.72, roughness: 0.32 });
  for (let i = 0; i < 5; i++) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.0115, 0.003, 8, 14), ringMat);
    ring.rotation.y = Math.PI / 2;
    ring.position.set(-0.108 + i * 0.054, 0.198, 0.019);
    wallCalendarGroup.add(ring);
  }

  // Layered paper calendar board
  const calBoard = new THREE.Mesh(
    new THREE.BoxGeometry(0.32, 0.40, 0.017),
    new THREE.MeshStandardMaterial({ color: 0xeadfce, roughness: 0.88 })
  );
  calBoard.position.z = 0.007;
  wallCalendarGroup.add(calBoard);

  updateWallCalendarTexture(new Date(), true);
  const calFace = new THREE.Mesh(
    new THREE.PlaneGeometry(0.308, 0.388),
    new THREE.MeshStandardMaterial({
      map: wallCalendarTexture,
      emissiveMap: wallCalendarTexture,
      emissive: new THREE.Color(0xffe8d2),
      emissiveIntensity: 0.16,
      roughness: 0.82,
    })
  );
  calFace.position.z = 0.016;
  wallCalendarGroup.add(calFace);
  wallTimeStationGroup.add(wallCalendarGroup);

  // Single unified tap hitbox spanning BOTH the Clock & Calendar together
  const stationHitbox = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.52, 0.16), new THREE.MeshBasicMaterial({ visible: false }));
  stationHitbox.position.set(-0.33, 1.98, -2.59);
  wallTimeStationGroup.add(stationHitbox);

  scene.add(wallTimeStationGroup);
  registerInteractable(wallTimeStationGroup, 'time_calendar');

  // Glowing Wall Fairy Lights (Interactive)
  const fairy = new THREE.Group();
  const pts = [];
  for (let i = 0; i <= 20; i++) {
    const u = i / 20;
    pts.push(new THREE.Vector3(-0.6 + u * 3.4, 2.58 - Math.abs(Math.sin(u * Math.PI * 2)) * 0.26 - u * 0.1, -2.64));
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  fairy.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 36, 0.004, 5, false), new THREE.MeshStandardMaterial({ color: 0x2d241e })));
  const glowTex = createGlowTex('rgba(255, 224, 150, 1)');
  for (let i = 1; i < 14; i++) {
    const pt = curve.getPoint(i / 14);
    const mat = new THREE.MeshStandardMaterial({ color: 0xfff0c8, emissive: 0xffc666, emissiveIntensity: 2.2 });
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.022, 10, 10), mat);
    bulb.position.copy(pt).add(new THREE.Vector3(0, -0.022, 0.01));
    fairy.add(bulb);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xffd584, transparent: true, opacity: 0.72, blending: THREE.AdditiveBlending, depthWrite: false }));
    halo.position.copy(bulb.position); halo.scale.set(0.24, 0.24, 1); fairy.add(halo);
    fairyBulbs.push({ mat, halo, phase: Math.random() * 6.28 });
  }
  const hitbox = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.34, 0.24), new THREE.MeshBasicMaterial({ visible: false }));
  hitbox.position.set(1.1, 2.48, -2.56); fairy.add(hitbox);
  scene.add(fairy);
  registerInteractable(fairy, 'fairy');
}

export function buildDeskAndProps() {
  const woodMat = new THREE.MeshStandardMaterial({ map: createWoodTexture('#a37852', '#704d31', 3, 2), roughness: 0.58 });
  const metalMat = new THREE.MeshStandardMaterial({ color: 0x26242b, metalness: 0.55, roughness: 0.35 });

  const desktop = new THREE.Mesh(new THREE.BoxGeometry(1.92, 0.06, 0.84), woodMat);
  desktop.position.set(0, 0.75, 0.34); desktop.castShadow = true; desktop.receiveShadow = true;
  scene.add(desktop);

  [[-0.86, 0.0], [0.86, 0.0], [-0.86, 0.68], [0.86, 0.68]].forEach(([lx, lz]) => {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.72, 0.055), metalMat);
    leg.position.set(lx, 0.36, lz); scene.add(leg);
  });

  // Desk Chair behind Alice
  const chair = new THREE.Group(); chair.position.set(0, 0, -0.50);
  const cush = new THREE.MeshStandardMaterial({ color: 0x302b36, roughness: 0.88 });
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.08, 0.50), cush); seat.position.y = 0.46; chair.add(seat);
  const back = new THREE.Mesh(new THREE.BoxGeometry(0.50, 0.62, 0.07), cush); back.position.set(0, 0.82, -0.22); back.rotation.x = -0.08; chair.add(back);
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.42, 10), metalMat); stem.position.y = 0.22; chair.add(stem);
  scene.add(chair);

  const shadowPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(0.68, 0.56),
    new THREE.MeshBasicMaterial({ map: createShadowTex(), transparent: true, opacity: 0.5, depthWrite: false })
  );
  shadowPlane.rotation.x = -Math.PI / 2; shadowPlane.position.set(0, 0.784, -0.02);
  scene.add(shadowPlane);

  // Open Laptop (Interactive)
  const laptop = new THREE.Group(); laptop.position.set(-0.46, 0.782, 0.30); laptop.rotation.y = 0.42;
  const lMat = new THREE.MeshStandardMaterial({ color: 0x3b3d46, metalness: 0.6, roughness: 0.32 });
  const base = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.014, 0.25), lMat); base.position.y = 0.007; laptop.add(base);
  const lid = new THREE.Group(); lid.position.set(0, 0.014, -0.122); lid.rotation.x = -0.34;
  const lidBack = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.23, 0.01), lMat); lidBack.position.y = 0.115; lid.add(lidBack);
  const sTex = createLaptopTexture();
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.335, 0.205), new THREE.MeshStandardMaterial({ map: sTex, emissiveMap: sTex, emissive: 0xffffff, emissiveIntensity: 0.9 }));
  scr.position.set(0, 0.115, 0.006); lid.add(scr);
  laptop.add(lid);
  scene.add(laptop);
  registerInteractable(laptop, 'laptop');

  // Open Notebook + Pastel Highlighters (Interactive)
  const nb = new THREE.Group(); nb.position.set(0.11, 0.782, 0.38); nb.rotation.y = -0.12;
  nb.add(new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.008, 0.29), new THREE.MeshStandardMaterial({ color: 0x3d333b })));
  const pMat = new THREE.MeshStandardMaterial({ map: createNotebookTexture(), roughness: 0.88 });
  [-0.10, 0.10].forEach((px, i) => {
    const pg = new THREE.Mesh(new THREE.BoxGeometry(0.195, 0.012, 0.275), pMat);
    pg.position.set(px, 0.013, 0); pg.rotation.z = i === 0 ? 0.03 : -0.03; nb.add(pg);
  });
  [{ c: 0xf7ee88, x: -0.25, z: 0.08, r: 0.45 }, { c: 0xffa8cc, x: -0.21, z: 0.14, r: 0.72 }, { c: 0x9cf0be, x: -0.29, z: 0.02, r: 0.22 }].forEach((h) => {
    const pen = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.014, 0.022), new THREE.MeshStandardMaterial({ color: h.c, roughness: 0.45 }));
    pen.position.set(h.x, 0.012, h.z); pen.rotation.y = h.r; nb.add(pen);
  });
  scene.add(nb);
  registerInteractable(nb, 'notebook');

  // Steaming Ceramic Mug (Interactive)
  const mug = new THREE.Group(); mug.position.set(0.49, 0.782, 0.34);
  mug.add(new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.068, 0.008, 16), new THREE.MeshStandardMaterial({ color: 0x805a3b })));
  const mugMat = new THREE.MeshStandardMaterial({ color: 0x2b2321, roughness: 0.32 });
  const mBody = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.044, 0.11, 20), mugMat); mBody.position.y = 0.063; mBody.castShadow = true; mug.add(mBody);
  const liq = new THREE.Mesh(new THREE.CircleGeometry(0.043, 16), new THREE.MeshStandardMaterial({ color: 0x5c2f18, roughness: 0.18 }));
  liq.rotation.x = -Math.PI / 2; liq.position.y = 0.106; mug.add(liq);
  const hdl = new THREE.Mesh(new THREE.TorusGeometry(0.032, 0.008, 8, 16, Math.PI), mugMat);
  hdl.position.set(0.046, 0.065, 0); hdl.rotation.z = -Math.PI / 2; mug.add(hdl);
  scene.add(mug);
  registerInteractable(mug, 'mug');

  // Warm Articulated Desk Lamp (Interactive)
  const lamp = new THREE.Group(); lamp.position.set(-0.75, 0.782, 0.08); lamp.rotation.y = 0.45;
  const brass = new THREE.MeshStandardMaterial({ color: 0xb88b58, metalness: 0.5, roughness: 0.35 });
  const matte = new THREE.MeshStandardMaterial({ color: 0x2c262a, roughness: 0.55 });
  const lb = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.105, 0.028, 18), matte); lb.position.y = 0.014; lamp.add(lb);
  const la = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.014, 0.34, 8), brass); la.position.set(-0.04, 0.18, 0); la.rotation.z = 0.24; lamp.add(la);
  const ua = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.012, 0.32, 8), brass); ua.position.set(0.04, 0.44, 0); ua.rotation.z = -0.82; lamp.add(ua);
  const shade = new THREE.Mesh(new THREE.ConeGeometry(0.115, 0.14, 18, 1, true), new THREE.MeshStandardMaterial({ color: 0x2c262a, side: THREE.DoubleSide }));
  shade.position.set(0.18, 0.49, 0); shade.rotation.z = 0.45; lamp.add(shade);
  deskBulbMesh = new THREE.Mesh(new THREE.SphereGeometry(0.036, 12, 12), new THREE.MeshStandardMaterial({ color: 0xfff5db, emissive: 0xffb85c, emissiveIntensity: 3.0 }));
  deskBulbMesh.position.set(0.19, 0.46, 0); lamp.add(deskBulbMesh);
  deskLampGlowSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: createGlowTex('rgba(255, 200, 120, 1)'), color: 0xffc06a, transparent: true, opacity: 0.62, blending: THREE.AdditiveBlending, depthWrite: false }));
  deskLampGlowSprite.position.set(0.20, 0.44, 0); deskLampGlowSprite.scale.set(0.46, 0.46, 1); lamp.add(deskLampGlowSprite);
  scene.add(lamp);
  registerInteractable(lamp, 'lamp');
}

export function createCurvedPortraitGeo(aspect, scale, curveDepth) {
  const h = 0.94 * scale;
  const w = h * aspect;
  const geo = new THREE.PlaneGeometry(w, h, 24, 20);
  const pos = geo.attributes.position;
  const depthFactor = aspect > 0.9 ? 0.72 : 1.0;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i);
    const nx = Math.max(-1, Math.min(1, x / (w * 0.5)));
    pos.setXYZ(i, x, y + h * 0.5, -nx * nx * curveDepth * depthFactor);
  }
  geo.computeVertexNormals();
  return geo;
}

export function buildAlice25DBillboard() {
  alicePivotGroup = new THREE.Group();
  alicePivotGroup.position.set(0, 0.72 + state.verticalOffset, -0.25);
  scene.add(alicePivotGroup);

  aliceMotionGroup = new THREE.Group();
  alicePivotGroup.add(aliceMotionGroup);

  // Immediately render illustrated Alice starter portrait so she's NEVER invisible!
  const starter = createStarterPortrait(state.outfit, state.expression);
  state.portraitAspect = starter.aspect;

  alicePortraitMat = new THREE.MeshStandardMaterial({
    map: starter.texture,
    emissiveMap: starter.texture,
    emissive: new THREE.Color(0xffcfa2),
    emissiveIntensity: 0.45,
    color: new THREE.Color(0xffe4cc),
    transparent: true,
    opacity: 1.0,
    alphaTest: 0.015,
    roughness: 0.86,
    side: THREE.DoubleSide,
    depthWrite: false,
  });

  alicePrevMat = alicePortraitMat.clone();
  alicePrevMat.opacity = 0.0;

  const geo = createCurvedPortraitGeo(state.portraitAspect, state.portraitScale, state.curveDepth);
  alicePrevMesh = new THREE.Mesh(geo.clone(), alicePrevMat);
  alicePrevMesh.position.z = -0.002;
  alicePrevMesh.visible = false;
  alicePrevMesh.renderOrder = 2;
  aliceMotionGroup.add(alicePrevMesh);

  alicePortraitMesh = new THREE.Mesh(geo, alicePortraitMat);
  alicePortraitMesh.renderOrder = 3;
  aliceMotionGroup.add(alicePortraitMesh);

  aliceRimHalo = new THREE.Sprite(new THREE.SpriteMaterial({
    map: createGlowTex('rgba(255, 200, 145, 1)'), color: 0xffc688,
    transparent: true, opacity: 0.24, blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  aliceRimHalo.position.set(0, 0.52, -0.10);
  aliceRimHalo.scale.set(1.05, 1.15, 1);
  aliceRimHalo.renderOrder = 1;
  aliceMotionGroup.add(aliceRimHalo);

  registerInteractable(alicePivotGroup, 'alice');
}

export function rebuildAliceGeometry() {
  if (!alicePortraitMesh || !alicePrevMesh) return;
  const geo = createCurvedPortraitGeo(state.portraitAspect, state.portraitScale, state.curveDepth);
  alicePortraitMesh.geometry.dispose(); alicePortraitMesh.geometry = geo;
  alicePrevMesh.geometry.dispose(); alicePrevMesh.geometry = geo.clone();
  alicePivotGroup.position.y = 0.72 + state.verticalOffset;
}

export function applyPortraitTextureToBillboard(tex, aspect, crossfade = true) {
  if (!alicePortraitMat || !alicePrevMat) return;
  if (crossfade && alicePortraitMat.map && alicePortraitMat.map !== tex) {
    alicePrevMat.map = alicePortraitMat.map;
    alicePrevMat.emissiveMap = alicePortraitMat.emissiveMap;
    alicePrevMat.opacity = 1.0;
    alicePrevMat.needsUpdate = true;
    alicePrevMesh.visible = true;

    alicePortraitMat.opacity = 0.0;
    state.aliceAnim.crossfade = 0.0;
  } else {
    alicePrevMesh.visible = false;
    alicePortraitMat.opacity = 1.0;
    state.aliceAnim.crossfade = 1.0;
  }
  state.portraitAspect = THREE.MathUtils.clamp(aspect, 0.45, 1.45);
  alicePortraitMat.map = tex;
  alicePortraitMat.emissiveMap = tex;
  alicePortraitMat.needsUpdate = true;
  rebuildAliceGeometry();
  updateAliceRelighting();
}

const _relightTint = new THREE.Color();
const _relightEmTint = new THREE.Color();

export function updateAliceRelighting() {
  if (!alicePortraitMat) return;
  let emStr = 0.44, haloHex = 0xffc688, haloOp = 0.22;

  if (state.mode === 'evening') {
    if (state.lampOn) {
      _relightTint.setHex(0xffd7b3); _relightEmTint.setHex(0xffc999); emStr = state.fairyOn ? 0.48 : 0.42; haloHex = 0xffb86c; haloOp = 0.26;
    } else if (state.fairyOn) {
      _relightTint.setHex(0xc9bedb); _relightEmTint.setHex(0xdcb89e); emStr = 0.36; haloHex = 0xffd088; haloOp = 0.20;
    } else {
      _relightTint.setHex(0x9cb0de); _relightEmTint.setHex(0x889ec9); emStr = 0.30; haloHex = 0x7a96d6; haloOp = 0.14;
    }
  } else if (state.mode === 'morning') {
    _relightTint.setHex(state.lampOn ? 0xfff8ee : 0xf2f7ff); _relightEmTint.setHex(0xf5f9ff); emStr = 0.56; haloHex = 0xdbeeff; haloOp = 0.15;
  } else {
    _relightTint.setHex(0xffdfc2); _relightEmTint.setHex(0xffcfa3); emStr = state.lampOn ? 0.52 : 0.46; haloHex = 0xffbd75; haloOp = 0.28;
  }

  if (alicePortraitMat) {
    alicePortraitMat.color.copy(_relightTint);
    alicePortraitMat.emissive.copy(_relightEmTint);
    alicePortraitMat.emissiveIntensity = emStr;
  }
  if (alicePrevMat) {
    alicePrevMat.color.copy(_relightTint);
    alicePrevMat.emissive.copy(_relightEmTint);
    alicePrevMat.emissiveIntensity = emStr;
  }
  if (aliceRimHalo) {
    aliceRimHalo.material.color.setHex(haloHex);
    aliceRimHalo.material.opacity = haloOp;
  }
}

// Pre-allocated emotion kinetics table (avoids object allocation every frame)
export const KINETICS_PRESETS = Object.freeze({
  rage: Object.freeze({ breathRate: 3.6, breathAmp: 0.018, swayAmp: 0.008, droopY: 0.0, shake: 0.016, haloHex: 0xff4c58, particle: 'sparkle', hop: 0.02 }),
  anger: Object.freeze({ breathRate: 3.6, breathAmp: 0.018, swayAmp: 0.008, droopY: 0.0, shake: 0.009, haloHex: 0xff4c58, particle: 'sparkle', hop: 0.02 }),
  annoyed: Object.freeze({ breathRate: 2.3, breathAmp: 0.012, swayAmp: 0.022, droopY: -0.006, shake: 0.003, haloHex: 0xc278ff, particle: 'sparkle', hop: 0.015 }),
  terror: Object.freeze({ breathRate: 4.0, breathAmp: 0.016, swayAmp: 0.006, droopY: -0.012, shake: 0.018, haloHex: 0x4de0d0, particle: 'sparkle', hop: 0.045 }),
  fear: Object.freeze({ breathRate: 4.0, breathAmp: 0.016, swayAmp: 0.006, droopY: -0.012, shake: 0.010, haloHex: 0x4de0d0, particle: 'sparkle', hop: 0.045 }),
  apprehension: Object.freeze({ breathRate: 4.0, breathAmp: 0.016, swayAmp: 0.006, droopY: -0.012, shake: 0.004, haloHex: 0x4de0d0, particle: 'sparkle', hop: 0.045 }),
  excited: Object.freeze({ breathRate: 2.8, breathAmp: 0.016, swayAmp: 0.020, droopY: 0.012, shake: 0, haloHex: 0xffd266, particle: 'heart', hop: 0.055 }),
  surprised: Object.freeze({ breathRate: 2.8, breathAmp: 0.016, swayAmp: 0.020, droopY: 0.012, shake: 0, haloHex: 0xffd266, particle: 'sparkle', hop: 0.055 }),
  grief: Object.freeze({ breathRate: 1.25, breathAmp: 0.014, swayAmp: 0.007, droopY: -0.026, shake: 0.005, haloHex: 0x6c9ef0, particle: 'sparkle', hop: 0.008 }),
  sad: Object.freeze({ breathRate: 1.25, breathAmp: 0.014, swayAmp: 0.007, droopY: -0.026, shake: 0, haloHex: 0x6c9ef0, particle: 'sparkle', hop: 0.008 }),
  happy: Object.freeze({ breathRate: 2.2, breathAmp: 0.013, swayAmp: 0.028, droopY: 0.006, shake: 0, haloHex: 0xff85a8, particle: 'heart', hop: 0.042 }),
  pensive: Object.freeze({ breathRate: 1.4, breathAmp: 0.009, swayAmp: 0.024, droopY: -0.014, shake: 0, haloHex: 0xb6a4dc, particle: 'sparkle', hop: 0.012 }),
  default: Object.freeze({ breathRate: 2.0, breathAmp: 0.011, swayAmp: 0.015, droopY: 0, shake: 0, haloHex: 0xffc688, particle: 'sparkle', hop: 0.032 }),
});

export const KINETICS_BY_EXPR = Object.freeze({
  rage: KINETICS_PRESETS.rage,
  anger: KINETICS_PRESETS.anger,
  aggressiveness: KINETICS_PRESETS.anger,
  loathing: KINETICS_PRESETS.anger,
  annoyance: KINETICS_PRESETS.annoyed,
  disgust: KINETICS_PRESETS.annoyed,
  contempt: KINETICS_PRESETS.annoyed,
  terror: KINETICS_PRESETS.terror,
  fear: KINETICS_PRESETS.fear,
  apprehension: KINETICS_PRESETS.apprehension,
  ecstasy: KINETICS_PRESETS.excited,
  excited: KINETICS_PRESETS.excited,
  surprise: KINETICS_PRESETS.surprised,
  amazement: KINETICS_PRESETS.surprised,
  awe: KINETICS_PRESETS.surprised,
  grief: KINETICS_PRESETS.grief,
  sadness: KINETICS_PRESETS.sad,
  disappointment: KINETICS_PRESETS.sad,
  remorse: KINETICS_PRESETS.sad,
  love: KINETICS_PRESETS.happy,
  admiration: KINETICS_PRESETS.happy,
  joy: KINETICS_PRESETS.happy,
  happy: KINETICS_PRESETS.happy,
  optimism: KINETICS_PRESETS.happy,
  boredom: KINETICS_PRESETS.pensive,
  distraction: KINETICS_PRESETS.pensive,
  pensiveness: KINETICS_PRESETS.pensive,
  thinking: KINETICS_PRESETS.pensive,
  submission: KINETICS_PRESETS.pensive,
});

export function getEmotionKinetics(exprKey) {
  return KINETICS_BY_EXPR[exprKey || state.expression] || KINETICS_PRESETS.default;
}

export function triggerAliceBounce() {
  markActiveInteraction();
  const kin = getEmotionKinetics(state.expression);
  if (aliceRimHalo) {
    aliceRimHalo.material.color.setHex(kin.haloHex);
  }
  if (state.reducedMotion) return;
  state.aliceAnim.bounceTime = 1.0;
  state.aliceAnim.tiltImpulse = (Math.random() > 0.5 ? 1 : -1) * (kin.hop > 0.04 ? 0.11 : 0.075);
  state.aliceAnim.glowBoost = 1.0;
  if (kin.shake > 0) state.aliceAnim.shakeTime = 1.0;
  spawnEmotionParticles(kin.particle, kin.hop > 0.04 ? 6 : 4);
}

// =========================================================================
// 9. PARTICLES (MUG STEAM, EMOTION SPARKLES/HEARTS, DUST MOTES)
// =========================================================================
const emotionTextures = {
  sparkle: createParticleSymbolTex('✦', '#ffe399'),
  heart: createParticleSymbolTex('♥', '#ff7b96'),
  note: createParticleSymbolTex('♪', '#a8d8ff'),
};
const _defaultParticleOrigin = new THREE.Vector3(0, 1.48, -0.22);
let steamGlowTex = null;

export function buildAtmosphericParticles() {
  steamGlowTex = createGlowTex('rgba(255, 248, 240, 1)');
  for (let i = 0; i < 10; i++) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: steamGlowTex, transparent: true, opacity: 0, depthWrite: false }));
    sp.renderOrder = 4; resetSteam(sp, Math.random());
    scene.add(sp); steamParticles.push(sp);
  }

  const cnt = 64;
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(cnt * 3);
  for (let i = 0; i < cnt; i++) {
    pos[i * 3] = (Math.random() - 0.5) * 4.2;
    pos[i * 3 + 1] = 0.6 + Math.random() * 2.0;
    pos[i * 3 + 2] = -2.2 + Math.random() * 3.2;
  }
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  dustMotes = new THREE.Points(geo, new THREE.PointsMaterial({
    size: 0.028, map: createGlowTex('rgba(255, 236, 190, 1)'), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  scene.add(dustMotes);
}

export function resetSteam(sp, p = 0, boost = false) {
  sp.userData = {
    age: p * 2.3, life: 2.1 + Math.random() * 0.8,
    vx: (Math.random() - 0.5) * 0.016, vy: (boost ? 0.14 : 0.075) + Math.random() * 0.03,
    vz: (Math.random() - 0.5) * 0.016, baseScale: boost ? 0.14 : 0.09,
  };
  sp.position.set(0.49 + (Math.random() - 0.5) * 0.025, 0.90 + p * 0.2, 0.34 + (Math.random() - 0.5) * 0.025);
}

export function puffExtraSteam() {
  if (state.reducedMotion) return;
  markActiveInteraction();
  if (!steamGlowTex) steamGlowTex = createGlowTex('rgba(255, 248, 240, 1)');
  for (let i = 0; i < 7; i++) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: steamGlowTex, transparent: true, opacity: 0.42, depthWrite: false }));
    sp.renderOrder = 4; resetSteam(sp, 0, true); sp.userData.temp = true;
    scene.add(sp); steamParticles.push(sp);
  }
}

export function spawnEmotionParticles(type = 'sparkle', count = 4, origin = _defaultParticleOrigin) {
  if (state.reducedMotion) return;
  markActiveInteraction();
  const tex = emotionTextures[type] || emotionTextures.sparkle;
  for (let i = 0; i < count; i++) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, opacity: 1, depthWrite: false }));
    sp.renderOrder = 5;
    sp.position.set(origin.x + (Math.random() - 0.5) * 0.38, origin.y + (Math.random() - 0.3) * 0.16, origin.z + (Math.random() - 0.5) * 0.14);
    const s = 0.075 + Math.random() * 0.04; sp.scale.set(s, s, 1);
    sp.userData = { age: 0, life: 1.35 + Math.random() * 0.5, vx: (Math.random() - 0.5) * 0.13, vy: 0.22 + Math.random() * 0.14, wobble: Math.random() * 6.28 };
    scene.add(sp); emotionParticles.push(sp);
  }
}

// =========================================================================
// 10. INTERACTIVE ROOM ACTIONS, BOTTOM SHEETS & 9:16 SELFIE MODE
// =========================================================================
export function updateLampVisuals() {
  deskSpotLight.intensity = state.lampOn ? (state.mode === 'evening' ? 2.85 : 1.3) : 0;
  deskBulbMesh.material.emissiveIntensity = state.lampOn ? 3.0 : 0.05;
  deskLampGlowSprite.visible = state.lampOn;
  const btn = document.getElementById('room-toggle-lamp');
  btn.classList.toggle('active', state.lampOn);
  btn.setAttribute('aria-pressed', String(state.lampOn));
  document.getElementById('room-lamp-state').textContent = state.lampOn ? 'ON' : 'OFF';
}

export function updateFairyVisuals() {
  fairyLightPoint.intensity = state.fairyOn ? (state.mode === 'evening' ? 1.15 : 0.35) : 0;
  fairyBulbs.forEach((b) => {
    b.mat.emissiveIntensity = state.fairyOn ? 2.2 : 0.05;
    b.halo.visible = state.fairyOn;
  });
  const btn = document.getElementById('room-toggle-fairy');
  btn.classList.toggle('active', state.fairyOn);
  btn.setAttribute('aria-pressed', String(state.fairyOn));
  document.getElementById('room-fairy-state').textContent = state.fairyOn ? 'ON' : 'OFF';
}

// =========================================================================
// 14. BATTERY-AWARE ANIMATION LOOP (VISIBILITY PAUSE + IDLE THROTTLING)
// =========================================================================
const clock = new THREE.Clock();
let lastSkyTick = 0;
let rafId = null;
let lastRenderMs = 0;

export function startAnimationLoop() {
  if (rafId !== null || document.hidden) return;
  clock.start();
  lastRenderMs = 0;
  rafId = requestAnimationFrame(animate);
}

export function stopAnimationLoop() {
  if (rafId !== null) {
    cancelAnimationFrame(rafId);
    rafId = null;
  }
  clock.stop();
}

export function animate(nowMs = performance.now()) {
  if (document.hidden) {
    rafId = null;
    return;
  }
  rafId = requestAnimationFrame(animate);

  const isActive = camAnim.active
    || state.aliceAnim.crossfade < 1.0
    || state.aliceAnim.bounceTime > 0
    || state.aliceAnim.shakeTime > 0
    || emotionParticles.length > 0
    || (nowMs - state.lastInteractionTime < 2000);

  // Throttle idle redraws (reduced motion -> ~4fps when idle, mobile portrait -> ~30fps when idle, full 60fps when interacting)
  if (!isActive) {
    const minInterval = state.reducedMotion ? 250 : (isPortraitViewport() ? 32 : 0);
    if (minInterval > 0 && (nowMs - lastRenderMs) < minInterval) {
      return;
    }
  }
  lastRenderMs = nowMs;

  const dt = Math.min(clock.getDelta(), 0.05);
  const t = clock.getElapsedTime();

  // 1. Smooth Camera Preset / Bottom-Sheet Framing Lerp
  if (camAnim.active) {
    camAnim.progress = Math.min(1, camAnim.progress + dt * 2.4);
    const ease = 1 - Math.pow(1 - camAnim.progress, 3);
    camera.position.lerpVectors(camAnim.startPos, camAnim.endPos, ease);
    controls.target.lerpVectors(camAnim.startTarget, camAnim.endTarget, ease);
    camera.fov = THREE.MathUtils.lerp(camAnim.startFov, camAnim.endFov, ease);
    camera.updateProjectionMatrix();
    if (camAnim.progress >= 1) camAnim.active = false;
  }

  controls.update();

  // 2. Dual-Layer Expression Crossfade (~350ms, instant under reduced motion)
  if (state.aliceAnim.crossfade < 1.0 && alicePortraitMat && alicePrevMat) {
    state.aliceAnim.crossfade = state.reducedMotion
      ? 1.0
      : Math.min(1.0, state.aliceAnim.crossfade + dt * 2.9);
    const cf = state.aliceAnim.crossfade;
    const s = cf * cf * (3 - 2 * cf);
    alicePortraitMat.opacity = s;
    alicePrevMat.opacity = 1.0 - s;
    if (cf >= 1.0) alicePrevMesh.visible = false;
  }

  // 3. 2.5D Alice Cylindrical Y-Axis Billboarding, Breathing & Spring Bounce
  if (alicePivotGroup && aliceMotionGroup) {
    const dx = camera.position.x - alicePivotGroup.position.x;
    const dz = camera.position.z - alicePivotGroup.position.z;
    const camAngleY = Math.atan2(dx, dz);

    const targetY = (state.trackingMode === 'follow' || state.cameraPreset === 'selfie')
      ? camAngleY + (state.reducedMotion ? 0 : state.pointer.x * 0.045)
      : THREE.MathUtils.clamp(camAngleY * 0.30, -0.34, 0.34) + (state.reducedMotion ? 0 : state.pointer.x * 0.03);

    const diff = Math.atan2(Math.sin(targetY - alicePivotGroup.rotation.y), Math.cos(targetY - alicePivotGroup.rotation.y));
    alicePivotGroup.rotation.y += diff * (state.reducedMotion ? 1 : Math.min(1, dt * 6.8));

    if (state.reducedMotion) {
      aliceMotionGroup.scale.set(1.0, 1.0, 1.0);
      aliceMotionGroup.position.set(0, 0, 0);
      aliceMotionGroup.rotation.z = 0;
      state.aliceAnim.bounceTime = 0;
      state.aliceAnim.shakeTime = 0;
    } else {
      const kin = getEmotionKinetics(state.expression);
      const breath = Math.sin(t * kin.breathRate);
      let sy = 1.0 + breath * kin.breathAmp;
      let sx = 1.0 - breath * (kin.breathAmp * 0.36);
      let py = kin.droopY;
      let px = 0.0;
      let rz = Math.sin(t * 0.95) * kin.swayAmp;

      if (state.aliceAnim.bounceTime > 0) {
        state.aliceAnim.bounceTime = Math.max(0, state.aliceAnim.bounceTime - dt * 1.75);
        const env = Math.sin(state.aliceAnim.bounceTime * Math.PI);
        const hop = Math.sin(state.aliceAnim.bounceTime * Math.PI * 2) * env;
        py += Math.max(0, hop) * kin.hop;
        sy += env * 0.032;
        sx += env * 0.018;
        rz += state.aliceAnim.tiltImpulse * env;
      }

      if (state.aliceAnim.shakeTime > 0 || kin.shake >= 0.010) {
        state.aliceAnim.shakeTime = Math.max(0, state.aliceAnim.shakeTime - dt * 1.2);
        const amp = kin.shake * (0.45 + 0.55 * state.aliceAnim.shakeTime);
        px = Math.sin(t * 42.0) * amp;
        rz += Math.cos(t * 36.0) * amp * 1.4;
      }

      aliceMotionGroup.scale.set(sx, sy, 1.0);
      aliceMotionGroup.position.x = THREE.MathUtils.lerp(aliceMotionGroup.position.x, px, dt * 18);
      aliceMotionGroup.position.y = THREE.MathUtils.lerp(aliceMotionGroup.position.y, py, dt * 10);
      aliceMotionGroup.rotation.z = THREE.MathUtils.lerp(aliceMotionGroup.rotation.z, rz, dt * 8);
    }

    if (state.aliceAnim.glowBoost > 0) {
      state.aliceAnim.glowBoost = state.reducedMotion ? 0 : Math.max(0, state.aliceAnim.glowBoost - dt * 1.15);
      if (aliceRimHalo) aliceRimHalo.scale.setScalar(1.06 + state.aliceAnim.glowBoost * 0.24);
    }
  }

  // 4. Fairy Lights Twinkle & Radio Glow
  if (state.fairyOn && !state.reducedMotion) {
    fairyBulbs.forEach((b) => {
      const tw = 0.72 + 0.28 * Math.sin(t * 2.3 + b.phase);
      b.mat.emissiveIntensity = (state.mode === 'evening' ? 2.3 : 1.0) * tw;
      b.halo.material.opacity = (state.mode === 'evening' ? 0.72 : 0.3) * tw;
    });
  }
  if (state.audioPlaying && radioGlowLight && !state.reducedMotion) {
    radioGlowLight.intensity = 1.05 + Math.sin(t * 3.1) * 0.28;
  }

  // 5. Rising Mug Steam
  if (!state.reducedMotion) {
    for (let i = steamParticles.length - 1; i >= 0; i--) {
      const sp = steamParticles[i];
      const ud = sp.userData;
      ud.age += dt;
      if (ud.age >= ud.life) {
        if (ud.temp) {
          scene.remove(sp); sp.material.dispose(); steamParticles.splice(i, 1);
          continue;
        }
        resetSteam(sp, 0, false);
      }
      const p = ud.age / ud.life;
      sp.position.x += ud.vx * dt + Math.sin(t * 2.1 + i) * 0.0004;
      sp.position.y += ud.vy * dt;
      sp.position.z += ud.vz * dt;
      const sc = ud.baseScale * (0.65 + p * 1.4);
      sp.scale.set(sc, sc, 1);
      sp.material.opacity = Math.sin(p * Math.PI) * (ud.temp ? 0.42 : 0.24);
    }
  }

  // 6. Floating Sparkles / Hearts / Music Notes
  for (let i = emotionParticles.length - 1; i >= 0; i--) {
    const sp = emotionParticles[i];
    const ud = sp.userData;
    ud.age += dt;
    if (ud.age >= ud.life) {
      scene.remove(sp); sp.material.dispose(); emotionParticles.splice(i, 1);
      continue;
    }
    const p = ud.age / ud.life;
    sp.position.y += ud.vy * dt;
    sp.position.x += (ud.vx + Math.sin(t * 5 + ud.wobble) * 0.075) * dt;
    sp.material.opacity = 1 - Math.pow(p, 1.8);
  }

  // 7. Dust Motes, Window Sky & Live 3D Wall Clock Hands
  updateWallClockHands(new Date());
  if (!state.reducedMotion) {
    if (dustMotes && dustMotes.material.opacity > 0.01) dustMotes.rotation.y = t * 0.02;
    if (t - lastSkyTick > 0.08) { lastSkyTick = t; updateWindowSky(t); }
  }

  // 8. 3D-Tracked Overlays
  appHooks.update3DOverlays?.();

  renderer.render(scene, camera);
}
export function getSceneHandles() {
  return {
    scene,
    camera,
    renderer,
    controls,
    raycaster,
    interactables,
    alicePivotGroup,
    alicePortraitMat,
    alicePrevMat,
  };
}

export function setRadioLightVisuals(playing) {
  if (radioGlowLight) radioGlowLight.intensity = playing ? 1.25 : 0;
  if (radioDialMat) radioDialMat.emissiveIntensity = playing ? 2.0 : 0.45;
}

export function applySceneAtmosphereLighting(mode) {
  let defaultLamp = true;
  let defaultFairy = true;

  if (mode === 'evening') {
    scene.background.setHex(0x100c14);
    scene.fog.color.setHex(0x130e17); scene.fog.density = 0.08;
    ambientLight.color.setHex(0x4a3d5c); ambientLight.intensity = 0.58;
    hemiLight.color.setHex(0x6b6090); hemiLight.groundColor.setHex(0x2a1f1d); hemiLight.intensity = 0.54;
    sunLight.color.setHex(0x88a4ff); sunLight.intensity = 0.55;
    windowFillLight.color.setHex(0x4d60ad); windowFillLight.intensity = 0.65;
    laptopScreenLight.intensity = 0.52;
    sunShaftMesh.material.opacity = 0;
    if (dustMotes) dustMotes.material.opacity = 0.14;
    defaultLamp = true; defaultFairy = true;
  } else if (mode === 'morning') {
    scene.background.setHex(0x9ec8eb);
    scene.fog.color.setHex(0xd4e2ec); scene.fog.density = 0.032;
    ambientLight.color.setHex(0xdce8f8); ambientLight.intensity = 0.92;
    hemiLight.color.setHex(0xfff8ee); hemiLight.groundColor.setHex(0x876f5c); hemiLight.intensity = 0.95;
    sunLight.color.setHex(0xfff1d6); sunLight.intensity = 2.1;
    windowFillLight.color.setHex(0xcbe6ff); windowFillLight.intensity = 1.45;
    laptopScreenLight.intensity = 0.18;
    sunShaftMesh.material.color.setHex(0xfff2d6); sunShaftMesh.material.opacity = 0.095;
    if (dustMotes) dustMotes.material.opacity = 0.35;
    defaultLamp = false; defaultFairy = false;
  } else {
    scene.background.setHex(0x36242b);
    scene.fog.color.setHex(0x4a322d); scene.fog.density = 0.045;
    ambientLight.color.setHex(0xd99e7c); ambientLight.intensity = 0.78;
    hemiLight.color.setHex(0xffd2a6); hemiLight.groundColor.setHex(0x52392d); hemiLight.intensity = 0.85;
    sunLight.color.setHex(0xffb56b); sunLight.intensity = 2.0;
    windowFillLight.color.setHex(0xffb878); windowFillLight.intensity = 1.35;
    laptopScreenLight.intensity = 0.28;
    sunShaftMesh.material.color.setHex(0xffc987); sunShaftMesh.material.opacity = 0.13;
    if (dustMotes) dustMotes.material.opacity = 0.62;
    defaultLamp = true; defaultFairy = true;
  }

  return { defaultLamp, defaultFairy };
}
