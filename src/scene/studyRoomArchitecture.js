// ============================================================================
// Enclosed 3D PBR Study Room Architecture & Props (Abyssal v3)
// Split cleanly from studyRoomV2.js so every source module stays strictly < 1,500 lines.
// Features:
//  - Static-baked Sun DirectionalLight + single-pass Desk Lamp SpotLight (0 ms/frame runtime!)
//  - Enclosed 3D room shell (Venetian plaster, multi-plank walnut floor, woven rug, baseboards)
//  - Selective receiveShadow = true strictly on floor/rug/desk/bed/lower-wall (60 FPS fix!)
//  - Recessed walnut window alcove + 10/10 Zero-CPU GLSL Window Sky & Rain-on-Glass
//  - Sculpted Et furniture (bed, oak bookshelf, pothos plant, vintage FM radio, wall clock,
//    live wall calendar 'time_calendar', catenary fairy lights, chamfered desk & props)
// ============================================================================
import * as THREE from 'three';
import {
  createRoomMaterialMaps,
  createGalleryPosterTexture,
  createNotebookTexture,
  createLaptopScreenTexture,
  createWallClockDialTexture,
  createLiveWallCalendar,
  createRadioDialTexture,
  createSoftRadialGlowTex,
  createContactShadowTex,
} from '../engine/proceduralTextures.js';
import {
  bakeVertexAO,
  createAOArchitecturalPanel,
  createBeveledSlab,
  createSculptedMugGeometry,
  createSculptedLampGeometries,
  createOpenNotebookPagesGeo,
  createSculptedPillowGeometry,
  createSculptedDuvetGeometry,
  createSculptedClockHousingGeo,
  createPothosPlantGroup,
} from '../engine/proceduralGeometry.js';
import { createWindowSkyPane } from '../shaders/windowSkyShader.js';
import { createVolumetricSunShafts } from '../shaders/atmosphereShaders.js';

export function buildStudyRoomArchitecture({
  scene,
  registerInteractable,
  formatClockDisplay,
  getScheduleItemForDate,
  clockBrandLabel = 'ALICE • STUDIO',
  mobile = false,
}) {
  // =========================================================================
  // 1. LIGHTS (Baked Static Shadows: Sun Directional + Single-Pass Desk Spot)
  //    Zero shadow-casting PointLights; shadowMap.autoUpdate = false!
  // =========================================================================
  const shadowSize = mobile ? 512 : 1024;
  const ambientLight = new THREE.AmbientLight(0x524568, 0.56);
  scene.add(ambientLight);

  const hemiLight = new THREE.HemisphereLight(0x746aa0, 0x2e211e, 0.54);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(0x8ea8ff, 0.58);
  sunLight.position.set(-2.4, 2.55, -3.2);
  sunLight.target.position.set(0.2, 0.78, 0.15);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(shadowSize, shadowSize);
  sunLight.shadow.camera.near = 0.5;
  sunLight.shadow.camera.far = 10.5;
  sunLight.shadow.camera.left = -3.2;
  sunLight.shadow.camera.right = 3.2;
  sunLight.shadow.camera.top = 3.0;
  sunLight.shadow.camera.bottom = -2.0;
  sunLight.shadow.bias = -0.0008;
  sunLight.shadow.normalBias = 0.015;
  scene.add(sunLight);
  scene.add(sunLight.target);

  const windowFillLight = new THREE.PointLight(0x5066b8, 0.72, 6.2, 1.4);
  windowFillLight.position.set(-1.72, 1.72, -2.08);
  scene.add(windowFillLight);

  // Single-pass static-baked Desk Lamp SpotLight placed cleanly below the inward-angled bulb mouth
  const deskLampSpotLight = new THREE.SpotLight(0xffb563, 6.2, 4.4, Math.PI * 0.38, 0.55, 1.25);
  deskLampSpotLight.position.set(-0.57, 1.19, 0.23);
  deskLampSpotLight.target.position.set(-0.08, 0.76, 0.36);
  deskLampSpotLight.castShadow = true;
  deskLampSpotLight.shadow.mapSize.set(shadowSize, shadowSize);
  deskLampSpotLight.shadow.camera.near = 0.12;
  deskLampSpotLight.shadow.camera.far = 4.0;
  deskLampSpotLight.shadow.bias = -0.0006;
  deskLampSpotLight.shadow.normalBias = 0.012;
  scene.add(deskLampSpotLight);
  scene.add(deskLampSpotLight.target);

  // Soft warm ambient bounce around desk lamp shade (no shadow)
  const deskLampBounce = new THREE.PointLight(0xffb362, 1.55, 3.6, 1.45);
  deskLampBounce.position.set(-0.54, 1.14, 0.25);
  scene.add(deskLampBounce);

  const laptopScreenLight = new THREE.PointLight(0x98b6ff, 0.44, 1.7, 1.6);
  laptopScreenLight.position.set(-0.38, 0.96, 0.34);
  scene.add(laptopScreenLight);

  const fairyLightPoint = new THREE.PointLight(0xffca7a, 1.18, 4.4, 1.5);
  fairyLightPoint.position.set(0.95, 2.18, -2.22);
  scene.add(fairyLightPoint);

  // =========================================================================
  // 2. REAL ENCLOSED 3D STUDY ROOM + PROCEDURAL PBR MATERIALS + BAKED AO
  // =========================================================================
  const maps = createRoomMaterialMaps({ mobile });
  const softGlowTex = createSoftRadialGlowTex();

  const wallMat = new THREE.MeshStandardMaterial({
    color: 0xe3d8ca,
    map: maps.plasterMap,
    bumpMap: maps.plasterBump,
    bumpScale: 0.004,
    roughness: 0.92,
    vertexColors: true,
  });

  const trimMat = new THREE.MeshStandardMaterial({
    color: 0x523928,
    map: maps.woodMap,
    bumpMap: maps.woodBump,
    bumpScale: 0.005,
    roughness: 0.62,
  });

  const walnutMat = new THREE.MeshStandardMaterial({
    color: 0xb68a62,
    map: maps.woodMap,
    bumpMap: maps.woodBump,
    bumpScale: 0.006,
    roughness: 0.50,
    vertexColors: true,
  });

  const shelfWoodMat = new THREE.MeshStandardMaterial({
    color: 0x8e6648,
    map: maps.woodMap,
    bumpMap: maps.woodBump,
    bumpScale: 0.005,
    roughness: 0.62,
  });

  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xd4a866,
    metalness: 0.72,
    roughness: 0.28,
    bumpMap: maps.microDetailBump,
    bumpScale: 0.0015,
  });

  const matteSteelMat = new THREE.MeshStandardMaterial({
    color: 0x26242c,
    metalness: 0.52,
    roughness: 0.38,
    bumpMap: maps.microDetailBump,
    bumpScale: 0.0018,
  });

  // Hardwood Floor with baked perimeter corner AO
  const floorGeo = createAOArchitecturalPanel(6.6, 6.4, {
    segX: 16, segY: 16, bottomAO: 0.74, topAO: 0.66, leftAO: 0.70, rightAO: 0.70,
  });
  const floor = new THREE.Mesh(
    floorGeo,
    new THREE.MeshStandardMaterial({
      map: maps.floorMap,
      bumpMap: maps.floorBump,
      bumpScale: 0.008,
      roughness: 0.62,
      metalness: 0.05,
      vertexColors: true,
    }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  // Woven Bouclé Area Rug (beveled soft profile)
  const rugGeo = createBeveledSlab(2.68, 0.018, 2.26, 0.04, 2);
  bakeVertexAO(rugGeo, { minY: -0.009, maxY: 0.009, bottomAO: 0.68, topAO: 1.0 });
  const rug = new THREE.Mesh(
    rugGeo,
    new THREE.MeshStandardMaterial({
      map: maps.rugMap,
      bumpMap: maps.microDetailBump,
      bumpScale: 0.006,
      roughness: 0.95,
      vertexColors: true,
    }),
  );
  rug.position.set(0.28, 0.009, -0.44);
  rug.receiveShadow = true;
  scene.add(rug);

  // Ceiling with subtle corner AO
  const ceilingGeo = createAOArchitecturalPanel(6.6, 6.4, {
    segX: 10, segY: 10, bottomAO: 0.80, topAO: 0.76, leftAO: 0.78, rightAO: 0.78,
  });
  const ceiling = new THREE.Mesh(
    ceilingGeo,
    new THREE.MeshStandardMaterial({ color: 0xe6dfd6, roughness: 0.95, vertexColors: true }),
  );
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.y = 3.2;
  scene.add(ceiling);

  // Enclosed Room Walls around the Recessed Window Cutout (ZERO void anywhere)
  // Selective receiveShadow = true strictly on floor/rug/desk/bed/lower back wall bw4.
  const bw1 = new THREE.Mesh(
    createAOArchitecturalPanel(4.2, 3.2, { bottomAO: 0.68, topAO: 0.78, leftAO: 0.95, rightAO: 0.74, uvRepeatX: 1.8, uvRepeatY: 1.3 }),
    wallMat,
  );
  bw1.position.set(1.2, 1.6, -2.7);
  bw1.receiveShadow = false;
  scene.add(bw1);

  const bw2 = new THREE.Mesh(
    createAOArchitecturalPanel(0.9, 3.2, { bottomAO: 0.68, topAO: 0.78, leftAO: 0.72, rightAO: 0.95, uvRepeatX: 0.45, uvRepeatY: 1.3 }),
    wallMat,
  );
  bw2.position.set(-2.95, 1.6, -2.7);
  scene.add(bw2);

  const bw3 = new THREE.Mesh(
    createAOArchitecturalPanel(1.65, 0.92, { bottomAO: 0.92, topAO: 0.78, leftAO: 0.96, rightAO: 0.96, uvRepeatX: 0.75, uvRepeatY: 0.4 }),
    wallMat,
  );
  bw3.position.set(-1.72, 2.76, -2.7);
  scene.add(bw3);

  const bw4 = new THREE.Mesh(
    createAOArchitecturalPanel(1.65, 1.0, { bottomAO: 0.68, topAO: 0.88, leftAO: 0.96, rightAO: 0.96, uvRepeatX: 0.75, uvRepeatY: 0.45 }),
    wallMat,
  );
  bw4.position.set(-1.72, 0.5, -2.7);
  bw4.receiveShadow = true;
  scene.add(bw4);

  const lw = new THREE.Mesh(
    createAOArchitecturalPanel(6.4, 3.2, { bottomAO: 0.68, topAO: 0.78, leftAO: 0.72, rightAO: 0.76, uvRepeatX: 2.6, uvRepeatY: 1.3 }),
    wallMat,
  );
  lw.rotation.y = Math.PI / 2;
  lw.position.set(-3.2, 1.6, 0.4);
  lw.receiveShadow = false;
  scene.add(lw);

  const rw = new THREE.Mesh(
    createAOArchitecturalPanel(6.4, 3.2, { bottomAO: 0.68, topAO: 0.78, leftAO: 0.76, rightAO: 0.72, uvRepeatX: 2.6, uvRepeatY: 1.3 }),
    wallMat,
  );
  rw.rotation.y = -Math.PI / 2;
  rw.position.set(3.2, 1.6, 0.4);
  rw.receiveShadow = false;
  scene.add(rw);

  const fw = new THREE.Mesh(
    createAOArchitecturalPanel(6.6, 3.2, { bottomAO: 0.72, topAO: 0.80, leftAO: 0.76, rightAO: 0.76, uvRepeatX: 2.6, uvRepeatY: 1.3 }),
    wallMat,
  );
  fw.rotation.y = Math.PI;
  fw.position.set(0, 1.6, 3.6);
  scene.add(fw);

  // Architectural Walnut Baseboards & Subtle Crown Molding
  const baseboardBack = new THREE.Mesh(new THREE.BoxGeometry(6.48, 0.11, 0.03), trimMat);
  baseboardBack.position.set(0, 0.055, -2.685);
  scene.add(baseboardBack);
  const baseboardLeft = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.11, 6.4), trimMat);
  baseboardLeft.position.set(-3.185, 0.055, 0.4);
  scene.add(baseboardLeft);
  const baseboardRight = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.11, 6.4), trimMat);
  baseboardRight.position.set(3.185, 0.055, 0.4);
  scene.add(baseboardRight);

  const crownMat = new THREE.MeshStandardMaterial({ color: 0xe8e0d4, roughness: 0.88 });
  const crownBack = new THREE.Mesh(new THREE.BoxGeometry(6.48, 0.06, 0.05), crownMat);
  crownBack.position.set(0, 3.17, -2.675);
  scene.add(crownBack);

  // =========================================================================
  // 3. RECESSED 3D WALNUT WINDOW ALCOVE + 10/10 ZERO-CPU GLSL SKY & RAIN
  // =========================================================================
  const windowSky = createWindowSkyPane(1.76, 1.44);
  windowSky.mesh.position.set(-1.72, 1.65, -2.84);
  scene.add(windowSky.mesh);

  const windowGroup = new THREE.Group();
  windowGroup.position.set(-1.72, 1.65, -2.69);

  const tf = new THREE.Mesh(createBeveledSlab(1.80, 0.08, 0.18, 0.01, 2), trimMat);
  tf.position.set(0, 0.70, -0.02);
  const bf = new THREE.Mesh(createBeveledSlab(1.88, 0.075, 0.26, 0.014, 2), trimMat);
  bf.position.set(0, -0.69, 0.03);
  const lf = new THREE.Mesh(createBeveledSlab(0.085, 1.44, 0.18, 0.01, 2), trimMat);
  lf.position.set(-0.84, 0, -0.02);
  const rf = new THREE.Mesh(createBeveledSlab(0.085, 1.44, 0.18, 0.01, 2), trimMat);
  rf.position.set(0.84, 0, -0.02);

  const mv = new THREE.Mesh(createBeveledSlab(0.042, 1.34, 0.06, 0.008, 2), trimMat);
  mv.position.set(0, 0, -0.05);
  const mh = new THREE.Mesh(createBeveledSlab(1.62, 0.042, 0.06, 0.008, 2), trimMat);
  mh.position.set(0, 0.12, -0.05);
  const latch = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.024, 0.024), brassMat);
  latch.position.set(0.02, 0.12, -0.01);

  // Wall-mounted curtain rod & brackets positioned cleanly forward of the +0.16 windowsill lip
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 2.26, 12), brassMat);
  rod.rotation.z = Math.PI / 2;
  rod.position.set(0, 0.80, 0.185);
  [-1.13, 1.13].forEach((rx) => {
    const finial = new THREE.Mesh(new THREE.SphereGeometry(0.024, 12, 12), brassMat);
    finial.position.set(rx, 0.80, 0.185);
    windowGroup.add(finial);
  });
  [-0.96, 0.96].forEach((bx) => {
    const bracket = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.009, 0.18, 10), brassMat);
    bracket.rotation.x = Math.PI / 2;
    bracket.position.set(bx, 0.80, 0.095);
    windowGroup.add(bracket);
  });

  const curtainMat = new THREE.MeshStandardMaterial({
    color: 0xf0e7dc,
    bumpMap: maps.microDetailBump,
    bumpScale: 0.004,
    roughness: 0.92,
    transparent: true,
    opacity: 0.88,
    side: THREE.DoubleSide,
  });
  [-0.98, 0.98].forEach((cx) => {
    const cGeo = new THREE.PlaneGeometry(0.26, 1.72, 10, 12);
    const cPos = cGeo.attributes.position;
    for (let i = 0; i < cPos.count; i++) {
      const px = cPos.getX(i);
      const py = cPos.getY(i);
      cPos.setZ(i, Math.sin(px * 38.0) * 0.018 + (py < -0.5 ? 0.012 : 0));
    }
    cGeo.computeVertexNormals();
    const drape = new THREE.Mesh(cGeo, curtainMat);
    drape.position.set(cx, -0.05, 0.185);
    windowGroup.add(drape);
  });

  windowGroup.add(tf, bf, lf, rf, mv, mh, latch, rod);
  scene.add(windowGroup);

  const sunShafts = createVolumetricSunShafts(new THREE.Vector3(-1.72, 1.70, -2.55));
  scene.add(sunShafts.group);

  // =========================================================================
  // 4. SCULPTED BED, BOOKSHELF + POTHOS PLANT + VINTAGE FM RADIO
  // =========================================================================
  const bed = new THREE.Group();
  bed.position.set(1.85, 0, -1.78);

  const bedFrameGeo = createBeveledSlab(1.58, 0.28, 1.94, 0.022, 2);
  bakeVertexAO(bedFrameGeo, { minY: -0.14, maxY: 0.14, bottomAO: 0.56, topAO: 1.0 });
  const bBase = new THREE.Mesh(bedFrameGeo, walnutMat);
  bBase.position.y = 0.20;
  bBase.receiveShadow = true;
  bed.add(bBase);

  const bHeadGeo = createBeveledSlab(1.62, 0.86, 0.09, 0.022, 2);
  bakeVertexAO(bHeadGeo, { minY: -0.43, maxY: 0.43, bottomAO: 0.64, topAO: 1.0 });
  const bHead = new THREE.Mesh(bHeadGeo, walnutMat);
  bHead.position.set(0, 0.60, -0.92);
  bed.add(bHead);

  const linenMat = new THREE.MeshStandardMaterial({
    color: 0xeee5d8,
    bumpMap: maps.microDetailBump,
    bumpScale: 0.004,
    roughness: 0.92,
    vertexColors: true,
  });
  const mattrGeo = createBeveledSlab(1.48, 0.22, 1.84, 0.04, 3);
  bakeVertexAO(mattrGeo, { minY: -0.11, maxY: 0.11, bottomAO: 0.72, topAO: 1.0 });
  const mattr = new THREE.Mesh(mattrGeo, linenMat);
  mattr.position.y = 0.43;
  mattr.receiveShadow = true;
  bed.add(mattr);

  const duvetGeo = createSculptedDuvetGeometry(1.54, 0.16, 1.38);
  const duvetMat = new THREE.MeshStandardMaterial({
    color: 0xa28c7d,
    bumpMap: maps.microDetailBump,
    bumpScale: 0.006,
    roughness: 0.94,
    vertexColors: true,
  });
  const duvet = new THREE.Mesh(duvetGeo, duvetMat);
  duvet.position.set(0, 0.53, 0.25);
  duvet.receiveShadow = true;
  bed.add(duvet);

  const throwGeo = createSculptedDuvetGeometry(1.56, 0.06, 0.48);
  const throwMat = new THREE.MeshStandardMaterial({
    color: 0x9c4b52,
    bumpMap: maps.microDetailBump,
    bumpScale: 0.008,
    roughness: 0.95,
    vertexColors: true,
  });
  const knitThrow = new THREE.Mesh(throwGeo, throwMat);
  knitThrow.position.set(0, 0.625, 0.64);
  bed.add(knitThrow);

  const pillowGeo = createSculptedPillowGeometry(0.64, 0.21, 0.44);
  [-0.36, 0.36].forEach((px, idx) => {
    const pil = new THREE.Mesh(pillowGeo, linenMat);
    pil.position.set(px, 0.63, -0.60);
    pil.rotation.set(0.18, idx === 0 ? 0.08 : -0.08, 0);
    bed.add(pil);
  });
  scene.add(bed);

  // Sculpted Oak Bookshelf + Varied Books + Trailing Potted Pothos + Vintage FM Radio
  const shelf = new THREE.Group();
  shelf.position.set(-1.35, 0, -2.05);
  shelf.rotation.y = 0.22;

  const sideGeo = createBeveledSlab(0.05, 1.12, 0.35, 0.01, 2);
  [-0.44, 0.44].forEach((sx) => {
    const s = new THREE.Mesh(sideGeo, shelfWoodMat);
    s.position.set(sx, 0.56, 0);
    shelf.add(s);
  });
  const plankGeo = createBeveledSlab(0.92, 0.038, 0.36, 0.009, 2);
  [0.08, 0.44, 0.78, 1.09].forEach((sy) => {
    const p = new THREE.Mesh(plankGeo, shelfWoodMat);
    p.position.set(0, sy, 0);
    shelf.add(p);
  });
  const shelfBack = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.99, 0.014), trimMat);
  shelfBack.position.set(0, 0.58, -0.168);
  shelf.add(shelfBack);

  const bookColors = [0x9e323c, 0x3b6352, 0x485f85, 0xd49a5a, 0x7a4e68, 0xd9cbb8, 0x5c4a3d];
  [0.46, 0.80].forEach((sy, r) => {
    let bx = -0.36;
    for (let i = 0; i < 8; i++) {
      const bw = 0.038 + (i % 3) * 0.011;
      const bh = 0.21 + ((i * 17 + r * 9) % 6) * 0.014;
      const bkGeo = createBeveledSlab(bw, bh, 0.22, 0.005, 1);
      const bk = new THREE.Mesh(
        bkGeo,
        new THREE.MeshStandardMaterial({ color: bookColors[(i + r * 3) % bookColors.length], roughness: 0.76 }),
      );
      const tilt = i === 7 ? -0.18 : 0;
      bk.position.set(bx + bw / 2 + (tilt ? 0.025 : 0), sy + bh / 2, 0.015 + ((i % 2) * 0.01));
      bk.rotation.z = tilt;
      shelf.add(bk);
      bx += bw + 0.01;
    }
  });

  const { plant: pothosPlant, foliage: pothosFoliage } = createPothosPlantGroup();
  pothosPlant.position.set(-0.24, 1.11, 0.02);
  shelf.add(pothosPlant);

  const radio = new THREE.Group();
  radio.position.set(0.16, 1.22, 0.02);
  const radioBodyGeo = createBeveledSlab(0.36, 0.22, 0.18, 0.024, 3);
  bakeVertexAO(radioBodyGeo, { minY: -0.11, maxY: 0.11, bottomAO: 0.64, topAO: 1.0 });
  radio.add(new THREE.Mesh(
    radioBodyGeo,
    new THREE.MeshStandardMaterial({
      color: 0x623f2c,
      map: maps.woodMap,
      bumpMap: maps.woodBump,
      bumpScale: 0.004,
      roughness: 0.54,
      vertexColors: true,
    }),
  ));

  const grille = new THREE.Mesh(
    createBeveledSlab(0.175, 0.145, 0.014, 0.006, 2),
    new THREE.MeshStandardMaterial({
      color: 0xd9cbb4,
      bumpMap: maps.microDetailBump,
      bumpScale: 0.009,
      roughness: 0.90,
    }),
  );
  grille.position.set(-0.068, 0, 0.092);
  radio.add(grille);

  const radioDialTex = createRadioDialTexture();
  const radioDialMat = new THREE.MeshStandardMaterial({
    map: radioDialTex,
    emissiveMap: radioDialTex,
    color: 0xffddb0,
    emissive: 0xff9e3c,
    emissiveIntensity: 0.42,
    roughness: 0.28,
  });
  const dial = new THREE.Mesh(new THREE.PlaneGeometry(0.118, 0.064), radioDialMat);
  dial.position.set(0.10, 0.042, 0.094);
  radio.add(dial);

  [0.062, 0.132].forEach((kx) => {
    const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.018, 0.022, 18), brassMat);
    knob.rotation.x = Math.PI / 2;
    knob.position.set(kx, -0.042, 0.098);
    radio.add(knob);
  });

  const radioGlowLight = new THREE.PointLight(0xffaa52, 0.0, 1.35);
  radioGlowLight.position.set(0.10, 0.04, 0.20);
  radio.add(radioGlowLight);

  shelf.add(radio);
  scene.add(shelf);
  registerInteractable(radio, 'radio');

  // =========================================================================
  // 5. MUSEUM-MATTED GALLERY WALL POSTERS
  // =========================================================================
  [
    { x: 0.60, y: 2.08, w: 0.42, h: 0.54, v: 1 },
    { x: 1.12, y: 1.86, w: 0.40, h: 0.52, v: 2 },
    { x: 1.64, y: 2.00, w: 0.44, h: 0.56, v: 0 },
  ].forEach((p) => {
    const frameGeo = createBeveledSlab(p.w + 0.046, p.h + 0.046, 0.026, 0.008, 2);
    const fr = new THREE.Mesh(frameGeo, trimMat);
    fr.position.set(p.x, p.y, -2.676);
    scene.add(fr);

    const art = new THREE.Mesh(
      new THREE.PlaneGeometry(p.w, p.h),
      new THREE.MeshStandardMaterial({ map: createGalleryPosterTexture(p.v), roughness: 0.72 }),
    );
    art.position.set(p.x, p.y, -2.658);
    scene.add(art);
  });

  // =========================================================================
  // 6. PHYSICAL 3D WALL CLOCK & LIVE WALL CALENDAR STATION ('time_calendar')
  // =========================================================================
  const wallTimeStationGroup = new THREE.Group();
  const wallClockGroup = new THREE.Group();
  wallClockGroup.position.set(-0.32, 2.02, -2.65);

  wallClockGroup.add(new THREE.Mesh(createSculptedClockHousingGeo(), walnutMat));

  const clockRim = new THREE.Mesh(new THREE.TorusGeometry(0.134, 0.008, 14, 42), brassMat);
  clockRim.position.z = 0.018;
  wallClockGroup.add(clockRim);

  const clockDialTex = createWallClockDialTexture({ brandLabel: clockBrandLabel });
  const clockFace = new THREE.Mesh(
    new THREE.CircleGeometry(0.128, 40),
    new THREE.MeshStandardMaterial({
      map: clockDialTex,
      emissiveMap: clockDialTex,
      emissive: new THREE.Color(0xffe8cc),
      emissiveIntensity: 0.16,
      roughness: 0.62,
    }),
  );
  clockFace.position.z = 0.016;
  wallClockGroup.add(clockFace);

  const darkHandMat = new THREE.MeshStandardMaterial({ color: 0x241915, roughness: 0.42, metalness: 0.25 });
  const secHandMat = new THREE.MeshStandardMaterial({ color: 0xc9384a, emissive: 0x6b1420, emissiveIntensity: 0.25, roughness: 0.35 });

  const wallClockHourPivot = new THREE.Group();
  wallClockHourPivot.position.z = 0.022;
  const hourHand = new THREE.Mesh(new THREE.BoxGeometry(0.009, 0.068, 0.004), darkHandMat);
  hourHand.position.y = 0.026;
  wallClockHourPivot.add(hourHand);
  wallClockGroup.add(wallClockHourPivot);

  const wallClockMinutePivot = new THREE.Group();
  wallClockMinutePivot.position.z = 0.026;
  const minHand = new THREE.Mesh(new THREE.BoxGeometry(0.007, 0.098, 0.004), darkHandMat);
  minHand.position.y = 0.039;
  wallClockMinutePivot.add(minHand);
  wallClockGroup.add(wallClockMinutePivot);

  const wallClockSecondPivot = new THREE.Group();
  wallClockSecondPivot.position.z = 0.030;
  const secHand = new THREE.Mesh(new THREE.BoxGeometry(0.0034, 0.115, 0.003), secHandMat);
  secHand.position.y = 0.040;
  wallClockSecondPivot.add(secHand);
  wallClockGroup.add(wallClockSecondPivot);

  const centerPin = new THREE.Mesh(new THREE.CylinderGeometry(0.0085, 0.0085, 0.012, 18), brassMat);
  centerPin.rotation.x = Math.PI / 2;
  centerPin.position.z = 0.033;
  wallClockGroup.add(centerPin);
  wallTimeStationGroup.add(wallClockGroup);

  const liveCalendar = createLiveWallCalendar({
    ...(formatClockDisplay ? { formatClockDisplay } : {}),
    ...(getScheduleItemForDate ? { getScheduleItemForDate } : {}),
  });
  const wallCalendarGroup = new THREE.Group();
  wallCalendarGroup.position.set(0.06, 1.95, -2.65);

  const calTopBar = new THREE.Mesh(createBeveledSlab(0.34, 0.024, 0.024, 0.006, 2), trimMat);
  calTopBar.position.set(0, 0.208, 0.010);
  wallCalendarGroup.add(calTopBar);

  const calPin = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.016, 14), brassMat);
  calPin.rotation.x = Math.PI / 2;
  calPin.position.set(0, 0.252, 0.007);
  wallCalendarGroup.add(calPin);

  [-0.062, 0.062].forEach((cx) => {
    const cord = new THREE.Mesh(
      new THREE.BoxGeometry(0.0045, 0.076, 0.0045),
      new THREE.MeshStandardMaterial({ color: 0x8f745c, roughness: 0.9 }),
    );
    cord.position.set(cx * 0.55, 0.232, 0.004);
    cord.rotation.z = cx > 0 ? 0.72 : -0.72;
    wallCalendarGroup.add(cord);
  });

  const ringMat = new THREE.MeshStandardMaterial({ color: 0x2c282b, metalness: 0.75, roughness: 0.30 });
  for (let i = 0; i < 5; i++) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.0115, 0.003, 10, 16), ringMat);
    ring.rotation.y = Math.PI / 2;
    ring.position.set(-0.108 + i * 0.054, 0.198, 0.021);
    wallCalendarGroup.add(ring);
  }

  const calBoard = new THREE.Mesh(
    createBeveledSlab(0.32, 0.40, 0.016, 0.006, 2),
    new THREE.MeshStandardMaterial({ color: 0xeadfce, roughness: 0.88 }),
  );
  calBoard.position.z = 0.007;
  wallCalendarGroup.add(calBoard);

  const calFace = new THREE.Mesh(
    new THREE.PlaneGeometry(0.308, 0.388),
    new THREE.MeshStandardMaterial({
      map: liveCalendar.texture,
      emissiveMap: liveCalendar.texture,
      emissive: new THREE.Color(0xffe8d2),
      emissiveIntensity: 0.15,
      roughness: 0.80,
    }),
  );
  calFace.position.z = 0.0175;
  wallCalendarGroup.add(calFace);
  wallTimeStationGroup.add(wallCalendarGroup);

  const stationHitbox = new THREE.Mesh(
    new THREE.BoxGeometry(0.78, 0.52, 0.16),
    new THREE.MeshBasicMaterial({ visible: false }),
  );
  stationHitbox.position.set(-0.13, 1.98, -2.59);
  wallTimeStationGroup.add(stationHitbox);
  scene.add(wallTimeStationGroup);
  registerInteractable(wallTimeStationGroup, 'time_calendar');

  // =========================================================================
  // 7. GLOWING CATENARY FAIRY LIGHTS (HDR Emissive -> Karis Dual-Kawase Bloom!)
  // =========================================================================
  const fairyGroup = new THREE.Group();
  const fairyBulbs = [];
  const fPts = [];
  for (let i = 0; i <= 24; i++) {
    const u = i / 24;
    fPts.push(new THREE.Vector3(-0.62 + u * 3.42, 2.58 - Math.abs(Math.sin(u * Math.PI * 2)) * 0.25 - u * 0.10, -2.635));
  }
  const fCurve = new THREE.CatmullRomCurve3(fPts);
  fairyGroup.add(new THREE.Mesh(
    new THREE.TubeGeometry(fCurve, 44, 0.0038, 6, false),
    new THREE.MeshStandardMaterial({ color: 0x2d241e, roughness: 0.7 }),
  ));
  const bulbGeo = new THREE.SphereGeometry(0.020, 12, 12);
  for (let i = 1; i < 14; i++) {
    const pt = fCurve.getPoint(i / 14);
    const mat = new THREE.MeshStandardMaterial({
      color: 0xfff2cc,
      emissive: 0xffc664,
      emissiveIntensity: 2.6,
      roughness: 0.2,
    });
    const bulb = new THREE.Mesh(bulbGeo, mat);
    bulb.position.copy(pt).add(new THREE.Vector3(0, -0.020, 0.012));
    fairyGroup.add(bulb);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: softGlowTex,
      color: 0xffd27c,
      transparent: true,
      opacity: 0.58,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    }));
    halo.position.copy(bulb.position);
    halo.scale.set(0.22, 0.22, 1);
    fairyGroup.add(halo);
    fairyBulbs.push({ mat, halo, phase: i * 0.78 });
  }
  const fairyHitbox = new THREE.Mesh(
    new THREE.BoxGeometry(3.6, 0.36, 0.24),
    new THREE.MeshBasicMaterial({ visible: false }),
  );
  fairyHitbox.position.set(1.1, 2.48, -2.56);
  fairyGroup.add(fairyHitbox);
  scene.add(fairyGroup);
  registerInteractable(fairyGroup, 'fairy');

  // =========================================================================
  // 8. SCULPTED CHAMFERED WALNUT DESK + ERGONOMIC CHAIR + DESKTOP PROPS
  // =========================================================================
  const desktopGeo = createBeveledSlab(1.94, 0.056, 0.86, 0.022, 3);
  bakeVertexAO(desktopGeo, { minY: -0.028, maxY: 0.028, bottomAO: 0.60, topAO: 1.0 });
  const desktop = new THREE.Mesh(desktopGeo, walnutMat);
  desktop.position.set(0, 0.752, 0.34);
  desktop.castShadow = true;
  desktop.receiveShadow = true;
  scene.add(desktop);

  const apron = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.036, 0.70), matteSteelMat);
  apron.position.set(0, 0.708, 0.34);
  scene.add(apron);

  [[-0.86, 0.0], [0.86, 0.0], [-0.86, 0.68], [0.86, 0.68]].forEach(([lx, lz]) => {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.017, 0.68, 14), matteSteelMat);
    leg.position.set(lx, 0.37, lz);
    scene.add(leg);
    const ferrule = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.016, 0.06, 14), brassMat);
    ferrule.position.set(lx, 0.03, lz);
    scene.add(ferrule);
  });

  const deskMat = new THREE.Mesh(
    createBeveledSlab(1.06, 0.005, 0.44, 0.024, 2),
    new THREE.MeshStandardMaterial({
      color: 0x2b2630,
      bumpMap: maps.microDetailBump,
      bumpScale: 0.004,
      roughness: 0.90,
    }),
  );
  deskMat.position.set(-0.08, 0.782, 0.35);
  deskMat.receiveShadow = true;
  scene.add(deskMat);

  const chair = new THREE.Group();
  chair.position.set(0, 0, -0.44);
  const chairSwivelGroup = new THREE.Group();
  const chairFabricMat = new THREE.MeshStandardMaterial({
    color: 0x352e3d,
    bumpMap: maps.microDetailBump,
    bumpScale: 0.005,
    roughness: 0.86,
    vertexColors: true,
  });
  const seatGeo = createBeveledSlab(0.54, 0.085, 0.50, 0.045, 3);
  bakeVertexAO(seatGeo, { minY: -0.042, maxY: 0.042, bottomAO: 0.62, topAO: 1.0 });
  const seat = new THREE.Mesh(seatGeo, chairFabricMat);
  seat.position.y = 0.46;
  chairSwivelGroup.add(seat);

  const backGeo = createBeveledSlab(0.50, 0.62, 0.075, 0.042, 3);
  bakeVertexAO(backGeo, { minY: -0.31, maxY: 0.31, bottomAO: 0.66, topAO: 1.0 });
  const back = new THREE.Mesh(backGeo, chairFabricMat);
  back.position.set(0, 0.80, -0.20);
  back.rotation.x = -0.08;
  chairSwivelGroup.add(back);
  chair.add(chairSwivelGroup);

  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.030, 0.034, 0.40, 14), matteSteelMat);
  stem.position.y = 0.24;
  chair.add(stem);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.026, 0.28), matteSteelMat);
    arm.position.set(Math.sin(a) * 0.14, 0.055, Math.cos(a) * 0.14);
    arm.rotation.y = a;
    chair.add(arm);
  }
  scene.add(chair);

  const shadowPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(0.68, 0.56),
    new THREE.MeshBasicMaterial({ map: createContactShadowTex(), transparent: true, opacity: 0.45, depthWrite: false }),
  );
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.set(0, 0.785, -0.02);
  scene.add(shadowPlane);

  // Chamfered Unibody Laptop ('laptop') — Glare-Free Self-Lit LCD
  const laptop = new THREE.Group();
  laptop.position.set(-0.46, 0.785, 0.30);
  laptop.rotation.y = 0.42;
  const aluMat = new THREE.MeshStandardMaterial({
    color: 0x454854,
    metalness: 0.68,
    roughness: 0.28,
    bumpMap: maps.microDetailBump,
    bumpScale: 0.001,
  });
  const lBase = new THREE.Mesh(createBeveledSlab(0.36, 0.014, 0.25, 0.012, 2), aluMat);
  lBase.position.y = 0.007;
  lBase.castShadow = true;
  lBase.receiveShadow = true;
  laptop.add(lBase);

  const kbWell = new THREE.Mesh(
    new THREE.BoxGeometry(0.31, 0.003, 0.115),
    new THREE.MeshStandardMaterial({ color: 0x1b1a22, roughness: 0.7 }),
  );
  kbWell.position.set(0, 0.0145, -0.025);
  laptop.add(kbWell);
  const trackpad = new THREE.Mesh(
    new THREE.BoxGeometry(0.11, 0.002, 0.068),
    new THREE.MeshStandardMaterial({ color: 0x343640, roughness: 0.38, metalness: 0.4 }),
  );
  trackpad.position.set(0, 0.0145, 0.072);
  laptop.add(trackpad);

  const lid = new THREE.Group();
  lid.position.set(0, 0.014, -0.120);
  lid.rotation.x = -0.34;
  const lidBack = new THREE.Mesh(createBeveledSlab(0.36, 0.23, 0.010, 0.012, 2), aluMat);
  lidBack.position.y = 0.115;
  lidBack.castShadow = true;
  lid.add(lidBack);

  const scr = new THREE.Mesh(
    new THREE.PlaneGeometry(0.336, 0.206),
    new THREE.MeshBasicMaterial({ map: createLaptopScreenTexture() }),
  );
  scr.position.set(0, 0.115, 0.0068);
  lid.add(scr);
  laptop.add(lid);
  const laptopHitbox = new THREE.Mesh(
    new THREE.BoxGeometry(0.56, 0.34, 0.44),
    new THREE.MeshBasicMaterial({ visible: false }),
  );
  laptopHitbox.position.set(0, 0.14, 0);
  laptop.add(laptopHitbox);
  scene.add(laptop);
  registerInteractable(laptop, 'laptop');

  // Arched-Page Open Notebook + 3 Tapered Pastel Highlighters ('notebook')
  const nb = new THREE.Group();
  nb.position.set(0.11, 0.785, 0.38);
  nb.rotation.y = -0.12;
  const nbCover = new THREE.Mesh(
    createBeveledSlab(0.425, 0.008, 0.295, 0.008, 2),
    new THREE.MeshStandardMaterial({ color: 0x453844, roughness: 0.78 }),
  );
  nbCover.position.y = 0.004;
  nbCover.castShadow = true;
  nbCover.receiveShadow = true;
  nb.add(nbCover);

  const nbPages = new THREE.Mesh(
    createOpenNotebookPagesGeo(0.40, 0.278),
    new THREE.MeshStandardMaterial({
      map: createNotebookTexture(),
      roughness: 0.88,
      vertexColors: true,
    }),
  );
  nbPages.position.y = 0.009;
  nbPages.receiveShadow = true;
  nb.add(nbPages);

  [
    { c: 0xf7ee88, x: -0.25, z: 0.08, r: 0.45 },
    { c: 0xffa8cc, x: -0.21, z: 0.14, r: 0.72 },
    { c: 0x9cf0be, x: -0.29, z: 0.02, r: 0.22 },
  ].forEach((h) => {
    const penGroup = new THREE.Group();
    penGroup.position.set(h.x, 0.011, h.z);
    penGroup.rotation.y = h.r;
    const penBody = new THREE.Mesh(
      createBeveledSlab(0.085, 0.013, 0.020, 0.006, 2),
      new THREE.MeshStandardMaterial({ color: 0xf4f1ec, roughness: 0.45 }),
    );
    penBody.position.x = -0.015;
    penBody.castShadow = true;
    const penCap = new THREE.Mesh(
      createBeveledSlab(0.036, 0.0145, 0.022, 0.006, 2),
      new THREE.MeshStandardMaterial({ color: h.c, roughness: 0.36 }),
    );
    penCap.position.x = 0.044;
    penCap.castShadow = true;
    penGroup.add(penBody, penCap);
    nb.add(penGroup);
  });
  const notebookHitbox = new THREE.Mesh(
    new THREE.BoxGeometry(0.54, 0.18, 0.40),
    new THREE.MeshBasicMaterial({ visible: false }),
  );
  notebookHitbox.position.set(0, 0.08, 0);
  nb.add(notebookHitbox);
  scene.add(nb);
  registerInteractable(nb, 'notebook');

  // Lathe-Turned Ceramic Mug on Cork Coaster ('mug')
  const mug = new THREE.Group();
  mug.position.set(0.49, 0.782, 0.34);

  const coaster = new THREE.Mesh(
    new THREE.CylinderGeometry(0.068, 0.070, 0.008, 24),
    new THREE.MeshStandardMaterial({
      color: 0x8d6544,
      bumpMap: maps.microDetailBump,
      bumpScale: 0.006,
      roughness: 0.88,
    }),
  );
  coaster.position.y = 0.004;
  coaster.receiveShadow = true;
  mug.add(coaster);

  const { bodyGeo: mugBodyGeo, handleGeo: mugHandleGeo } = createSculptedMugGeometry();
  const mugCeramicMat = new THREE.MeshStandardMaterial({
    color: 0x312725,
    roughness: 0.28,
    metalness: 0.05,
    bumpMap: maps.microDetailBump,
    bumpScale: 0.0012,
    vertexColors: true,
  });
  const mBody = new THREE.Mesh(mugBodyGeo, mugCeramicMat);
  mBody.position.y = 0.008;
  mBody.castShadow = true;
  mBody.receiveShadow = true;
  mug.add(mBody);

  const mHandle = new THREE.Mesh(mugHandleGeo, mugCeramicMat);
  mHandle.position.y = 0.008;
  mHandle.castShadow = true;
  mug.add(mHandle);

  const teaLiquid = new THREE.Mesh(
    new THREE.CircleGeometry(0.042, 22),
    new THREE.MeshStandardMaterial({ color: 0x5c2f18, roughness: 0.14, metalness: 0.08 }),
  );
  teaLiquid.rotation.x = -Math.PI / 2;
  teaLiquid.position.y = 0.104;
  mug.add(teaLiquid);
  scene.add(mug);
  registerInteractable(mug, 'mug');

  // Sculpted Lathe Articulated Brass & Matte Architect Lamp ('lamp')
  // Angled inward onto the desk workspace (-0.48 rad) with shadeOuter shadow disabled so spotlight floods the desk
  const lamp = new THREE.Group();
  lamp.position.set(-0.76, 0.782, 0.14);
  lamp.rotation.y = -0.48;
  const lampMatteMat = new THREE.MeshStandardMaterial({
    color: 0x2b252c,
    roughness: 0.46,
    metalness: 0.22,
    vertexColors: true,
  });
  const { baseGeo: lampBaseGeo, shadeOuterGeo, shadeInnerGeo } = createSculptedLampGeometries();

  const lb = new THREE.Mesh(lampBaseGeo, lampMatteMat);
  lb.castShadow = true;
  lb.receiveShadow = true;
  lamp.add(lb);

  const lowerArm = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.013, 0.34, 14), brassMat);
  lowerArm.position.set(-0.04, 0.20, 0);
  lowerArm.rotation.z = 0.24;
  lowerArm.castShadow = true;
  lamp.add(lowerArm);

  const elbowPin = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.032, 16), brassMat);
  elbowPin.rotation.x = Math.PI / 2;
  elbowPin.position.set(-0.08, 0.36, 0);
  lamp.add(elbowPin);

  const upperArm = new THREE.Mesh(new THREE.CylinderGeometry(0.010, 0.011, 0.33, 14), brassMat);
  upperArm.position.set(0.04, 0.455, 0);
  upperArm.rotation.z = -0.86;
  upperArm.castShadow = true;
  lamp.add(upperArm);

  const shadeGroup = new THREE.Group();
  shadeGroup.position.set(0.185, 0.445, 0);
  shadeGroup.rotation.z = 0.44;
  const shadeOuter = new THREE.Mesh(shadeOuterGeo, lampMatteMat);
  shadeOuter.castShadow = false;
  shadeGroup.add(shadeOuter);
  const shadeInnerMat = new THREE.MeshStandardMaterial({
    color: 0xffe4b0,
    emissive: 0xffa842,
    emissiveIntensity: 0.85,
    roughness: 0.30,
    metalness: 0.55,
    side: THREE.DoubleSide,
  });
  shadeGroup.add(new THREE.Mesh(shadeInnerGeo, shadeInnerMat));

  const deskBulbMat = new THREE.MeshStandardMaterial({
    color: 0xfff8e6,
    emissive: 0xffbe64,
    emissiveIntensity: 3.4,
    roughness: 0.15,
  });
  const deskBulbMesh = new THREE.Mesh(new THREE.SphereGeometry(0.035, 16, 16), deskBulbMat);
  deskBulbMesh.position.set(0, 0.055, 0);
  shadeGroup.add(deskBulbMesh);

  const deskLampGlowSprite = new THREE.Sprite(new THREE.SpriteMaterial({
    map: softGlowTex,
    color: 0xffc06a,
    transparent: true,
    opacity: 0.55,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  }));
  deskLampGlowSprite.position.set(0.01, 0.02, 0);
  deskLampGlowSprite.scale.set(0.46, 0.46, 1);
  shadeGroup.add(deskLampGlowSprite);
  lamp.add(shadeGroup);
  scene.add(lamp);
  registerInteractable(lamp, 'lamp');

  return {
    softGlowTex,
    ambientLight,
    hemiLight,
    sunLight,
    windowFillLight,
    deskLampSpotLight,
    deskLampBounce,
    laptopScreenLight,
    fairyLightPoint,
    radioDialMat,
    radioGlowLight,
    deskBulbMat,
    shadeInnerMat,
    deskLampGlowSprite,
    fairyBulbs,
    pothosFoliage,
    chairSwivelGroup,
    windowSky,
    sunShafts,
    liveCalendar,
    wallClockHourPivot,
    wallClockMinutePivot,
    wallClockSecondPivot,
  };
}
