// ============================================================================
// Abyssal "Et" Sculpted Procedural 3D Geometry Builders + Baked Vertex AO
// Eliminates primitive sharp boxes across the entire 3D room:
//  - Room wall/floor panels with baked corner, baseboard & ceiling AO
//  - Chamfered/beveled walnut slabs (desk, shelves, radio, headboard, frames)
//  - Lathe ceramic mug, spun-bell articulated architect lamp, lathe clock bezel
//  - Arched open notebook pages, plump creased pillows, lofted folded duvet
//  - Sculpted trailing potted pothos plant with arching botanical leaves
// ============================================================================
import * as THREE from 'three';

/**
 * Bakes vertical/cavity ambient occlusion into vertex colors (0 runtime cost).
 */
export function bakeVertexAO(geometry, { minY = 0, maxY = 1, bottomAO = 0.62, topAO = 1.0, cavityFn = null } = {}) {
  const pos = geometry.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const span = Math.max(0.0001, maxY - minY);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const t = Math.max(0, Math.min(1, (y - minY) / span));
    let ao = bottomAO + (topAO - bottomAO) * (t * t * (3 - 2 * t));
    if (cavityFn) ao *= cavityFn(x, y, z);
    ao = Math.max(0.32, Math.min(1.0, ao));
    colors[i * 3] = ao;
    colors[i * 3 + 1] = ao;
    colors[i * 3 + 2] = ao;
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geometry;
}

/**
 * Creates a subdivided room wall/floor/ceiling panel with soft architectural corner AO
 * baked into vertex colors so walls feel grounded and richly shaded at zero GPU cost!
 */
export function createAOArchitecturalPanel(width, height, {
  segX = 12,
  segY = 10,
  bottomAO = 0.68,
  topAO = 0.78,
  leftAO = 0.76,
  rightAO = 0.76,
  uvRepeatX = 1,
  uvRepeatY = 1,
} = {}) {
  const geo = new THREE.PlaneGeometry(width, height, segX, segY);
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  const colors = new Float32Array(pos.count * 3);

  for (let i = 0; i < pos.count; i++) {
    const u = uv.getX(i);
    const v = uv.getY(i);
    uv.setXY(i, u * uvRepeatX, v * uvRepeatY);

    // Smooth corner & edge AO attenuation (fades cleanly within ~18% of each boundary)
    const bot = bottomAO + (1 - bottomAO) * THREE.MathUtils.smoothstep(v, 0.0, 0.22);
    const top = topAO + (1 - topAO) * THREE.MathUtils.smoothstep(1.0 - v, 0.0, 0.18);
    const lft = leftAO + (1 - leftAO) * THREE.MathUtils.smoothstep(u, 0.0, 0.16);
    const rgt = rightAO + (1 - rightAO) * THREE.MathUtils.smoothstep(1.0 - u, 0.0, 0.16);
    const ao = bot * top * lft * rgt;
    colors[i * 3] = ao;
    colors[i * 3 + 1] = ao;
    colors[i * 3 + 2] = ao;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geo;
}

/**
 * Chamfered / beveled rounded slab with clean planar top-down UVs.
 */
export function createBeveledSlab(width, height, depth, radius = 0.012, bevelSegments = 3) {
  const bev = Math.min(height * 0.24, width * 0.18, depth * 0.24, radius * 0.6);
  const innerW = Math.max(0.002, width - bev * 2);
  const innerD = Math.max(0.002, depth - bev * 2);
  const r = Math.min(radius, innerW * 0.45, innerD * 0.45);
  const hw = innerW * 0.5 - r;
  const hd = innerD * 0.5 - r;

  const shape = new THREE.Shape();
  shape.moveTo(-hw, -hd - r);
  shape.lineTo(hw, -hd - r);
  shape.quadraticCurveTo(hw + r, -hd - r, hw + r, -hd);
  shape.lineTo(hw + r, hd);
  shape.quadraticCurveTo(hw + r, hd + r, hw, hd + r);
  shape.lineTo(-hw, hd + r);
  shape.quadraticCurveTo(-hw - r, hd + r, -hw - r, hd);
  shape.lineTo(-hw - r, -hd);
  shape.quadraticCurveTo(-hw - r, -hd - r, -hw, -hd - r);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.002, height - bev * 2),
    bevelEnabled: true,
    bevelThickness: bev,
    bevelSize: bev,
    bevelSegments,
    curveSegments: 8,
  });
  geo.rotateX(-Math.PI / 2);
  geo.center();

  const pos = geo.attributes.position;
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    uv[i * 2] = (pos.getX(i) + width * 0.5) / width;
    uv[i * 2 + 1] = (pos.getZ(i) + depth * 0.5) / depth;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Lathe-turned ceramic mug (thick rounded rim, inner cavity, foot ring) + TubeGeometry handle.
 */
export function createSculptedMugGeometry() {
  const profile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.036, 0.0),
    new THREE.Vector2(0.041, 0.006),
    new THREE.Vector2(0.045, 0.025),
    new THREE.Vector2(0.047, 0.075),
    new THREE.Vector2(0.049, 0.105),
    new THREE.Vector2(0.0475, 0.112),
    new THREE.Vector2(0.0445, 0.112),
    new THREE.Vector2(0.043, 0.104),
    new THREE.Vector2(0.041, 0.020),
    new THREE.Vector2(0.0, 0.016),
  ];
  const bodyGeo = new THREE.LatheGeometry(profile, 28);
  bakeVertexAO(bodyGeo, { minY: 0, maxY: 0.112, bottomAO: 0.64, topAO: 1.0 });

  const handleCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.044, 0.092, 0),
    new THREE.Vector3(0.074, 0.088, 0),
    new THREE.Vector3(0.080, 0.056, 0),
    new THREE.Vector3(0.068, 0.028, 0),
    new THREE.Vector3(0.042, 0.026, 0),
  ]);
  const handleGeo = new THREE.TubeGeometry(handleCurve, 20, 0.0072, 10, false);
  bakeVertexAO(handleGeo, { minY: 0.01, maxY: 0.10, bottomAO: 0.72, topAO: 1.0 });

  return { bodyGeo, handleGeo };
}

/**
 * Sculpted Articulated Brass & Matte Architect Lamp (Lathe stepped base + Bell Shade + Inner Gold Reflector).
 */
export function createSculptedLampGeometries() {
  const baseProfile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.105, 0.0),
    new THREE.Vector2(0.105, 0.010),
    new THREE.Vector2(0.098, 0.022),
    new THREE.Vector2(0.082, 0.030),
    new THREE.Vector2(0.026, 0.036),
    new THREE.Vector2(0.020, 0.046),
    new THREE.Vector2(0.0, 0.046),
  ];
  const baseGeo = new THREE.LatheGeometry(baseProfile, 28);
  bakeVertexAO(baseGeo, { minY: 0, maxY: 0.046, bottomAO: 0.58, topAO: 1.0 });

  const shadeProfile = [
    new THREE.Vector2(0.018, 0.155),
    new THREE.Vector2(0.044, 0.145),
    new THREE.Vector2(0.062, 0.115),
    new THREE.Vector2(0.088, 0.062),
    new THREE.Vector2(0.116, 0.006),
    new THREE.Vector2(0.119, 0.0),
    new THREE.Vector2(0.112, 0.0),
  ];
  const shadeOuterGeo = new THREE.LatheGeometry(shadeProfile, 28);
  bakeVertexAO(shadeOuterGeo, { minY: 0, maxY: 0.155, bottomAO: 0.78, topAO: 1.0 });

  const innerProfile = [
    new THREE.Vector2(0.111, 0.002),
    new THREE.Vector2(0.084, 0.060),
    new THREE.Vector2(0.056, 0.110),
    new THREE.Vector2(0.020, 0.140),
  ];
  const shadeInnerGeo = new THREE.LatheGeometry(innerProfile, 24);

  return { baseGeo, shadeOuterGeo, shadeInnerGeo };
}

/**
 * Arched open notebook pages rising naturally from the center gutter.
 */
export function createOpenNotebookPagesGeo(width = 0.39, depth = 0.27) {
  const geo = new THREE.PlaneGeometry(width, depth, 28, 8);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const nx = Math.abs(x) / (width * 0.5);
    const arch = Math.sin(Math.pow(nx, 0.72) * Math.PI) * 0.018 + (1.0 - Math.exp(-nx * 7.5)) * 0.008;
    pos.setY(i, arch);
  }
  geo.computeVertexNormals();
  bakeVertexAO(geo, {
    minY: 0,
    maxY: 0.026,
    bottomAO: 0.70,
    topAO: 1.0,
    cavityFn: (x) => 0.72 + 0.28 * Math.min(1.0, Math.abs(x) / 0.032),
  });
  return geo;
}

/**
 * Sculpted plump bed pillow with organic pinched seams & soft crown loft.
 */
export function createSculptedPillowGeometry(width = 0.62, height = 0.20, depth = 0.42) {
  const geo = new THREE.BoxGeometry(width, height, depth, 14, 6, 10);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const nx = x / (width * 0.5);
    const nz = z / (depth * 0.5);
    // Pillowy puff in middle, pinched flanges toward seams
    const puff = Math.cos(nx * Math.PI * 0.46) * Math.cos(nz * Math.PI * 0.46);
    const pinch = 0.22 + 0.78 * Math.pow(Math.max(0, puff), 0.72);
    const crease = 1.0 - 0.05 * Math.sin(nx * 6.0) * Math.cos(nz * 4.5);
    pos.setXYZ(i, x * (0.94 + 0.06 * puff), y * pinch * crease, z * (0.94 + 0.06 * puff));
  }
  geo.computeVertexNormals();
  bakeVertexAO(geo, { minY: -height * 0.5, maxY: height * 0.5, bottomAO: 0.66, topAO: 1.0 });
  return geo;
}

/**
 * Sculpted lofted bed duvet with gentle draped organic folds.
 */
export function createSculptedDuvetGeometry(width = 1.54, height = 0.16, depth = 1.38) {
  const geo = new THREE.BoxGeometry(width, height, depth, 20, 4, 18);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const nx = x / (width * 0.5);
    const nz = z / (depth * 0.5);
    const edgeDrop = Math.pow(Math.max(0, Math.abs(nx) - 0.78) / 0.22, 1.8) * 0.065;
    const fold = Math.sin(nx * 5.2 + nz * 3.1) * 0.011 + Math.cos(nz * 6.5 - nx * 2.0) * 0.008;
    const topMask = y > 0 ? 1.0 : 0.25;
    pos.setY(i, y + fold * topMask - edgeDrop);
  }
  geo.computeVertexNormals();
  bakeVertexAO(geo, { minY: -height * 0.5, maxY: height * 0.5, bottomAO: 0.64, topAO: 1.0 });
  return geo;
}

/**
 * Lathe-turned beveled walnut Wall Clock housing.
 */
export function createSculptedClockHousingGeo() {
  const profile = [
    new THREE.Vector2(0.0, -0.020),
    new THREE.Vector2(0.156, -0.020),
    new THREE.Vector2(0.160, -0.012),
    new THREE.Vector2(0.155, 0.012),
    new THREE.Vector2(0.144, 0.022),
    new THREE.Vector2(0.132, 0.022),
    new THREE.Vector2(0.130, 0.014),
    new THREE.Vector2(0.0, 0.014),
  ];
  const geo = new THREE.LatheGeometry(profile, 40);
  geo.rotateX(Math.PI / 2);
  bakeVertexAO(geo, { minY: -0.16, maxY: 0.16, bottomAO: 0.78, topAO: 1.0 });
  return geo;
}

/**
 * Sculpted Potted Pothos Plant for the Bookshelf (Lathe ceramic pot + curved trailing leaves).
 */
export function createPothosPlantGroup() {
  const plant = new THREE.Group();

  // Lathe ceramic planter pot
  const potProfile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.056, 0.0),
    new THREE.Vector2(0.066, 0.03),
    new THREE.Vector2(0.074, 0.105),
    new THREE.Vector2(0.078, 0.122),
    new THREE.Vector2(0.068, 0.122),
    new THREE.Vector2(0.064, 0.104),
    new THREE.Vector2(0.0, 0.098),
  ];
  const potGeo = new THREE.LatheGeometry(potProfile, 24);
  bakeVertexAO(potGeo, { minY: 0, maxY: 0.122, bottomAO: 0.62, topAO: 1.0 });
  const potMat = new THREE.MeshStandardMaterial({ color: 0xc27b5e, roughness: 0.72, vertexColors: true });
  plant.add(new THREE.Mesh(potGeo, potMat));

  const soil = new THREE.Mesh(
    new THREE.CircleGeometry(0.064, 18),
    new THREE.MeshStandardMaterial({ color: 0x35271d, roughness: 0.96 }),
  );
  soil.rotation.x = -Math.PI / 2;
  soil.position.y = 0.102;
  plant.add(soil);

  // Curved heart-leaf pothos geometry
  const leafShape = new THREE.Shape();
  leafShape.moveTo(0, 0);
  leafShape.bezierCurveTo(0.032, 0.012, 0.034, 0.055, 0, 0.088);
  leafShape.bezierCurveTo(-0.034, 0.055, -0.032, 0.012, 0, 0);
  const leafGeo = new THREE.ShapeGeometry(leafShape, 8);
  // Subtle natural leaf arch
  const lPos = leafGeo.attributes.position;
  for (let i = 0; i < lPos.count; i++) {
    const ly = lPos.getY(i);
    const lx = lPos.getX(i);
    lPos.setZ(i, -Math.pow(ly * 11, 1.6) * 0.014 + Math.abs(lx) * 0.18);
  }
  leafGeo.computeVertexNormals();

  const leafMats = [
    new THREE.MeshStandardMaterial({ color: 0x3a6e44, roughness: 0.56, side: THREE.DoubleSide }),
    new THREE.MeshStandardMaterial({ color: 0x4f8452, roughness: 0.52, side: THREE.DoubleSide }),
    new THREE.MeshStandardMaterial({ color: 0x2e5938, roughness: 0.60, side: THREE.DoubleSide }),
  ];

  const foliage = new THREE.Group();
  foliage.position.y = 0.105;

  // Lush crown + 2 gentle trailing vines over the bookshelf lip
  const leavesSpec = [
    { a: 0.1, tilt: 0.55, r: 0.02, y: 0.02, s: 1.05 },
    { a: 1.0, tilt: 0.78, r: 0.03, y: 0.01, s: 0.95 },
    { a: 1.9, tilt: 0.65, r: 0.025, y: 0.025, s: 1.0 },
    { a: 2.8, tilt: 0.88, r: 0.035, y: 0.01, s: 0.92 },
    { a: 3.7, tilt: 0.60, r: 0.02, y: 0.02, s: 1.08 },
    { a: 4.6, tilt: 0.85, r: 0.032, y: 0.015, s: 0.96 },
    { a: 5.5, tilt: 0.70, r: 0.028, y: 0.02, s: 1.02 },
    // Trailing front-left leaves
    { a: 0.45, tilt: 1.55, r: 0.072, y: -0.025, s: 0.90 },
    { a: 0.72, tilt: 1.85, r: 0.088, y: -0.075, s: 0.84 },
    { a: 5.85, tilt: 1.60, r: 0.074, y: -0.032, s: 0.88 },
    { a: 5.65, tilt: 1.92, r: 0.090, y: -0.085, s: 0.78 },
  ];

  leavesSpec.forEach((sp, idx) => {
    const leaf = new THREE.Mesh(leafGeo, leafMats[idx % leafMats.length]);
    leaf.position.set(Math.sin(sp.a) * sp.r, sp.y, Math.cos(sp.a) * sp.r);
    leaf.rotation.set(sp.tilt, sp.a, (idx % 2 === 0 ? 1 : -1) * 0.12);
    leaf.scale.setScalar(sp.s);
    foliage.add(leaf);
  });

  plant.add(foliage);
  return { plant, foliage };
}
