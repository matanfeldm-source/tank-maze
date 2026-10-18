// Builds the apartment. Units are metres; +x points east, +z points south,
// y is up. The main open-plan space spans x 0..11, z 0..10, with the
// hallway to the bedrooms running north from z = 0 between x 5.7 and 6.9.
import * as THREE from 'three';

export const H = 2.75; // ceiling height
const T = 0.15; // wall thickness

// Deterministic randomness so every visitor sees the same house.
function rng(seed) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function buildWorld(scene, renderer) {
  const colliders = []; // [x0, z0, x1, z1] rectangles that block walking
  const walkable = []; // meshes that accept click-to-walk
  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const loader = new THREE.TextureLoader();

  // ---------- textures ----------
  function canvasTex(w, h, draw, srgb = true) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c);
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = maxAniso;
    return t;
  }

  // 2.4 m square tile of wood-look porcelain planks (1.2 m x 0.2 m).
  const floorTex = canvasTex(1024, 1024, (g, w, h) => {
    const r = rng(7), rowH = h / 12, plankW = w / 2;
    for (let row = 0; row < 12; row++) {
      const off = [0, 0.33, 0.66, 0.5][Math.floor(r() * 4)] * plankW;
      for (let k = -1; k < 3; k++) {
        const x = k * plankW + off, y = row * rowH;
        const hue = 30 + r() * 6, sat = 26 + r() * 9, lig = 55 + r() * 8;
        g.fillStyle = `hsl(${hue},${sat}%,${lig}%)`;
        g.fillRect(x, y, plankW, rowH);
        for (let i = 0; i < 26; i++) {
          g.strokeStyle = `hsla(${hue - 4},${sat + 10}%,${lig - 18 - r() * 10}%,${0.08 + r() * 0.16})`;
          g.lineWidth = 0.6 + r() * 1.6;
          g.beginPath();
          const gy = y + r() * rowH, amp = r() * 3, ph = r() * 6;
          g.moveTo(x, gy);
          for (let s = 0; s <= plankW; s += 16) g.lineTo(x + s, gy + Math.sin(s / 60 + ph) * amp);
          g.stroke();
        }
        if (r() < 0.25) {
          g.fillStyle = `hsla(${hue - 6},45%,${lig - 25}%,0.35)`;
          g.beginPath();
          g.ellipse(x + r() * plankW, y + rowH / 2, 9 + r() * 6, 4, 0, 0, Math.PI * 2);
          g.fill();
        }
        g.strokeStyle = 'rgba(95,72,48,0.38)';
        g.lineWidth = 2;
        g.strokeRect(x + 1, y + 1, plankW - 2, rowH - 2);
      }
    }
  });

  const noiseTex = (base, amount, size = 256, seed = 3) =>
    canvasTex(size, size, (g, w, h) => {
      g.fillStyle = base; g.fillRect(0, 0, w, h);
      const r = rng(seed);
      for (let i = 0; i < w * h * 0.35; i++) {
        const v = r() < 0.5 ? 0 : 255;
        g.fillStyle = `rgba(${v},${v},${v},${r() * amount})`;
        g.fillRect(r() * w, r() * h, 1.5, 1.5);
      }
    });

  const fabricTex = noiseTex('#b5652b', 0.12, 256, 11);
  fabricTex.repeat.set(3, 3);
  const travertineTex = canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = '#e4dccb'; g.fillRect(0, 0, w, h);
    const r = rng(19);
    for (let i = 0; i < 260; i++) {
      g.strokeStyle = `rgba(170,150,120,${0.05 + r() * 0.12})`;
      g.lineWidth = 1 + r() * 3;
      g.beginPath();
      const y = r() * h;
      g.moveTo(0, y); g.bezierCurveTo(w * 0.3, y + r() * 20 - 10, w * 0.6, y + r() * 20 - 10, w, y + r() * 10 - 5);
      g.stroke();
    }
  });

  function grainTex(base, dark, seed) {
    return canvasTex(512, 256, (g, w, h) => {
      g.fillStyle = base; g.fillRect(0, 0, w, h);
      const r = rng(seed);
      for (let i = 0; i < 90; i++) {
        g.strokeStyle = dark.replace('A', (0.06 + r() * 0.18).toFixed(2));
        g.lineWidth = 0.7 + r() * 2.2;
        g.beginPath();
        const y = r() * h, ph = r() * 6, amp = 2 + r() * 5;
        g.moveTo(0, y);
        for (let x = 0; x <= w; x += 12) g.lineTo(x, y + Math.sin(x / 70 + ph) * amp);
        g.stroke();
      }
    });
  }
  const oakTex = grainTex('#b98a55', 'rgba(110,70,35,A)', 23);
  const oakLightTex = grainTex('#cfae80', 'rgba(130,95,55,A)', 29);

  // Shaker cabinet door: recessed centre panel with a bevelled frame.
  function shakerTex(color, shadow, light) {
    return canvasTex(256, 384, (g, w, h) => {
      g.fillStyle = color; g.fillRect(0, 0, w, h);
      const m = 30;
      g.fillStyle = shadow; g.fillRect(m, m, w - 2 * m, 5); g.fillRect(m, m, 5, h - 2 * m);
      g.fillStyle = light; g.fillRect(m, h - m - 4, w - 2 * m, 4); g.fillRect(w - m - 4, m, 4, h - 2 * m);
      g.strokeStyle = shadow; g.lineWidth = 3; g.strokeRect(1.5, 1.5, w - 3, h - 3);
    });
  }
  // Beadboard door used on the blue hallway wardrobes.
  function beadTex(color, shadow, light) {
    return canvasTex(256, 512, (g, w, h) => {
      g.fillStyle = color; g.fillRect(0, 0, w, h);
      const m = 24;
      for (let x = m + 14; x < w - m; x += 15) {
        g.fillStyle = shadow; g.fillRect(x, m, 2, h - 2 * m);
        g.fillStyle = light; g.fillRect(x + 2, m, 1, h - 2 * m);
      }
      g.strokeStyle = shadow; g.lineWidth = 4; g.strokeRect(m, m, w - 2 * m, h - 2 * m);
      g.strokeStyle = light; g.lineWidth = 2; g.strokeRect(m + 3, m + 3, w - 2 * m - 6, h - 2 * m - 6);
      g.strokeStyle = shadow; g.lineWidth = 3; g.strokeRect(1.5, 1.5, w - 3, h - 3);
    });
  }
  const cellShadeTex = canvasTex(64, 256, (g, w, h) => {
    for (let y = 0; y < h; y += 8) {
      const grd = g.createLinearGradient(0, y, 0, y + 8);
      grd.addColorStop(0, '#cfcfcb'); grd.addColorStop(0.7, '#a9a9a4'); grd.addColorStop(1, '#7e7e7a');
      g.fillStyle = grd; g.fillRect(0, y, w, 8);
    }
  });
  const zebraTex = canvasTex(64, 256, (g, w, h) => {
    for (let y = 0; y < h; y += 64) {
      g.fillStyle = '#f6f5f1'; g.fillRect(0, y, w, 40);
      g.fillStyle = '#d4d2cb'; g.fillRect(0, y + 40, w, 24);
      g.fillStyle = 'rgba(0,0,0,0.12)'; g.fillRect(0, y + 39, w, 1.5);
    }
  });
  const latticeTex = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#5b4632'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#d6b88c';
    for (let i = 0; i < 9; i++) { g.fillRect(i * 32, 0, 18, h); g.fillRect(0, i * 32, w, 18); }
  });
  const macrameTex = canvasTex(512, 512, (g, w, h) => {
    const cx = w / 2, cy = h / 2;
    g.strokeStyle = '#efe4cf'; g.lineCap = 'round';
    g.lineWidth = 10; g.beginPath(); g.arc(cx, cy, 120, 0, Math.PI * 2); g.stroke();
    g.lineWidth = 6; g.beginPath(); g.arc(cx, cy, 200, 0, Math.PI * 2); g.stroke();
    g.lineWidth = 4;
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2, b = ((i + 0.5) / 24) * Math.PI * 2;
      g.beginPath();
      g.moveTo(cx + Math.cos(a) * 125, cy + Math.sin(a) * 125);
      g.lineTo(cx + Math.cos(b) * 195, cy + Math.sin(b) * 195);
      g.lineTo(cx + Math.cos(a + Math.PI / 12) * 125, cy + Math.sin(a + Math.PI / 12) * 125);
      g.stroke();
      g.beginPath(); g.arc(cx + Math.cos(b) * 165, cy + Math.sin(b) * 165, 7, 0, Math.PI * 2);
      g.fillStyle = '#e8dcc4'; g.fill();
    }
    for (let i = 0; i < 160; i++) {
      const a = (i / 160) * Math.PI * 2;
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(cx + Math.cos(a) * 203, cy + Math.sin(a) * 203);
      g.lineTo(cx + Math.cos(a) * 240, cy + Math.sin(a) * 240);
      g.stroke();
    }
  });
  // Soft wash of light on the ceiling next to the cove-lit bulkheads.
  const glowTex = canvasTex(16, 256, (g, w, h) => {
    const grd = g.createLinearGradient(0, 0, 0, h);
    grd.addColorStop(0, 'rgba(255,214,160,0.85)');
    grd.addColorStop(0.35, 'rgba(255,214,160,0.3)');
    grd.addColorStop(1, 'rgba(255,214,160,0)');
    g.fillStyle = grd; g.fillRect(0, 0, w, h);
  });
  zebraTex.repeat.set(1, 3);
  glowTex.wrapS = glowTex.wrapT = THREE.ClampToEdgeWrapping;
  // Fake contact shadow under furniture.
  const shadowTex = canvasTex(128, 128, (g, w, h) => {
    const grd = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    grd.addColorStop(0, 'rgba(0,0,0,0.55)');
    grd.addColorStop(0.6, 'rgba(0,0,0,0.25)');
    grd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grd; g.fillRect(0, 0, w, h);
  });
  shadowTex.wrapS = shadowTex.wrapT = THREE.ClampToEdgeWrapping;

  const loadArt = (url) => {
    const t = loader.load(url);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = maxAniso;
    return t;
  };

  // ---------- materials ----------
  const std = (o) => new THREE.MeshStandardMaterial(o);
  const M = {
    wall: std({ color: 0xf1ebe0, roughness: 0.92 }),
    wallCool: std({ color: 0xeceae4, roughness: 0.92 }),
    ceiling: std({ color: 0xf7f4ee, roughness: 0.95 }),
    trim: std({ color: 0xfbfaf6, roughness: 0.6 }),
    floor: std({ map: floorTex, roughness: 0.42, metalness: 0 }),
    travertine: std({ map: travertineTex, roughness: 0.55 }),
    fabric: std({ map: fabricTex, roughness: 0.95 }),
    oak: std({ map: oakTex, roughness: 0.6 }),
    oakLight: std({ map: oakLightTex, roughness: 0.55 }),
    black: std({ color: 0x1d1d1f, roughness: 0.5, metalness: 0.3 }),
    navy: std({ color: 0x1f2a3a, roughness: 0.55 }),
    teal: std({ color: 0x6e8f91, roughness: 0.8 }),
    greyFabric: std({ color: 0x7b858f, roughness: 0.95 }),
    white: std({ color: 0xf5f3ee, roughness: 0.5 }),
    whiteGloss: std({ color: 0xf8f7f3, roughness: 0.25 }),
    counter: std({ color: 0xece5d6, roughness: 0.3 }),
    steel: std({ color: 0xc9ccd0, roughness: 0.28, metalness: 0.85 }),
    darkGlass: std({ color: 0x0c0d10, roughness: 0.08, metalness: 0.4 }),
    brass: std({ color: 0x8c7752, roughness: 0.35, metalness: 0.85 }),
    doorGrey: std({ color: 0x6f7880, roughness: 0.55, metalness: 0.2 }),
    hallDoor: std({ color: 0xf3f1ea, roughness: 0.45 }),
    windowNight: std({ color: 0x0b1220, roughness: 0.05, metalness: 0.5 }),
    windowFrame: std({ color: 0x6d7378, roughness: 0.4, metalness: 0.6 }),
    cellShade: std({ map: cellShadeTex, roughness: 0.9, side: THREE.DoubleSide }),
    zebra: std({ map: zebraTex, roughness: 0.9, emissive: 0x2a2620, side: THREE.DoubleSide }),
    lattice: std({ map: latticeTex, roughness: 0.8 }),
    leaf: std({ color: 0x3f6b3a, roughness: 0.8 }),
    leafLight: std({ color: 0x6f9a4a, roughness: 0.8 }),
    pot: std({ color: 0xf2efe6, roughness: 0.5 }),
    terracotta: std({ color: 0xc0714a, roughness: 0.8 }),
    plasticWhite: std({ color: 0xfafafa, roughness: 0.35 }),
    creamShaker: std({ map: shakerTex('#efe8d7', 'rgba(150,135,110,0.55)', 'rgba(255,255,255,0.7)'), roughness: 0.45 }),
    blueShaker: std({ map: shakerTex('#7d8ca8', 'rgba(40,50,70,0.5)', 'rgba(210,220,240,0.45)'), roughness: 0.45 }),
    beadBlue: std({ map: beadTex('#a2afcb', 'rgba(60,70,95,0.45)', 'rgba(235,240,255,0.55)'), roughness: 0.5 }),
    bulb: new THREE.MeshBasicMaterial({ color: 0xfff1d6 }),
    downlight: new THREE.MeshBasicMaterial({ color: 0xfffaf0 }),
    amberGlass: new THREE.MeshPhysicalMaterial({
      color: 0xd9a35c, roughness: 0.15, transmission: 0, transparent: true, opacity: 0.45,
      side: THREE.DoubleSide, emissive: 0x6b4214, emissiveIntensity: 0.6, depthWrite: false,
    }),
    glass: new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.05, transparent: true, opacity: 0.18, depthWrite: false }),
    glow: new THREE.MeshBasicMaterial({ map: glowTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }),
    shadow: new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }),
    macrame: std({ map: macrameTex, transparent: true, alphaTest: 0.3, roughness: 1, side: THREE.DoubleSide }),
    stairDark: std({ color: 0x2a2724, roughness: 1 }),
  };

  // ---------- helpers ----------
  const shared = new THREE.BoxGeometry(1, 1, 1);
  // Box with centre (x, z) and its bottom at y. Pass collide to block walking.
  function box(w, h, d, mat, x, y, z, { collide = false, parent = scene, ry = 0 } = {}) {
    const m = new THREE.Mesh(shared, mat);
    m.scale.set(w, h, d);
    m.position.set(x, y + h / 2, z);
    m.rotation.y = ry;
    parent.add(m);
    if (collide) colliders.push([x - w / 2, z - d / 2, x + w / 2, z + d / 2]);
    return m;
  }
  // Same, but from corner coordinates; handy for walls and cabinetry runs.
  function slab(x0, x1, y0, y1, z0, z1, mat, collide = false) {
    return box(x1 - x0, y1 - y0, z1 - z0, mat, (x0 + x1) / 2, y0, (z0 + z1) / 2, { collide: collide && y0 < 1.2 });
  }
  function block(x0, z0, x1, z1) { colliders.push([x0, z0, x1, z1]); }

  function plane(w, h, mat, x, y, z, rx = 0, ry = 0) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, 0);
    scene.add(m);
    return m;
  }
  function contactShadow(x, z, w, d, opacity = 1) {
    const mat = opacity === 1 ? M.shadow : Object.assign(M.shadow.clone(), { opacity });
    const m = plane(w, d, mat, x, 0.004, z, -Math.PI / 2);
    m.renderOrder = 1;
  }

  // Floor with world-space UVs so tiles line up across separate pieces.
  function floor(x0, z0, x1, z1, mat = M.floor, tile = 2.4) {
    const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0);
    g.rotateX(-Math.PI / 2);
    g.translate((x0 + x1) / 2, 0, (z0 + z1) / 2);
    const pos = g.attributes.position, uv = g.attributes.uv;
    for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i) / tile, -pos.getZ(i) / tile);
    const m = new THREE.Mesh(g, mat);
    scene.add(m);
    walkable.push(m);
    return m;
  }
  function ceiling(x0, z0, x1, z1, y = H) {
    const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0);
    g.rotateX(Math.PI / 2);
    g.translate((x0 + x1) / 2, y, (z0 + z1) / 2);
    scene.add(new THREE.Mesh(g, M.ceiling));
  }
  // Skirting board along a wall face. dir: which side of the line the room is on.
  function skirting(x0, z0, x1, z1) {
    const w = Math.abs(x1 - x0) || 0.012, d = Math.abs(z1 - z0) || 0.012;
    box(w, 0.08, d, M.trim, (x0 + x1) / 2, 0, (z0 + z1) / 2);
  }
  function light(x, y, z, intensity, distance, color = 0xffd7a8) {
    const l = new THREE.PointLight(color, intensity, distance, 2);
    l.position.set(x, y, z);
    scene.add(l);
    return l;
  }
  function downlight(x, z, y = H) {
    const m = new THREE.Mesh(new THREE.CircleGeometry(0.06, 20), M.downlight);
    m.rotation.x = Math.PI / 2;
    m.position.set(x, y - 0.003, z);
    scene.add(m);
  }
  function handle(x, y, z, len, axis = 'y', mat = M.brass) {
    const g = new THREE.CylinderGeometry(0.008, 0.008, len, 8);
    const m = new THREE.Mesh(g, mat);
    m.position.set(x, y, z);
    if (axis === 'x') m.rotation.z = Math.PI / 2;
    if (axis === 'z') m.rotation.x = Math.PI / 2;
    scene.add(m);
    return m;
  }
  // Rectangle of cabinet doors on a face. face: 'n','s','e','w' = direction the doors face.
  function doorPanel(face, a0, a1, y0, y1, plane, mat, depth = 0.02) {
    const along = a1 - a0, hgt = y1 - y0, mid = (a0 + a1) / 2;
    const off = { n: -depth / 2, s: depth / 2, e: depth / 2, w: -depth / 2 }[face];
    if (face === 'n' || face === 's') return box(along - 0.006, hgt - 0.006, depth, mat, mid, y0 + 0.003, plane + off);
    return box(depth, hgt - 0.006, along - 0.006, mat, plane + off, y0 + 0.003, mid);
  }
  function framedArt(tex, x, y, z, w, h, face, frameMat = M.brass) {
    const ry = { s: 0, n: Math.PI, e: Math.PI / 2, w: -Math.PI / 2 }[face];
    const grp = new THREE.Group();
    grp.position.set(x, y, z);
    grp.rotation.y = ry;
    const fw = 0.035;
    const fr = (bw, bh, px, py) => { const b = new THREE.Mesh(shared, frameMat); b.scale.set(bw, bh, 0.03); b.position.set(px, py, 0.015); grp.add(b); };
    fr(w + fw * 2, fw, 0, h / 2 + fw / 2); fr(w + fw * 2, fw, 0, -h / 2 - fw / 2);
    fr(fw, h, -w / 2 - fw / 2, 0); fr(fw, h, w / 2 + fw / 2, 0);
    const art = new THREE.Mesh(new THREE.PlaneGeometry(w, h), std({ map: tex, roughness: 0.8 }));
    art.position.z = 0.012;
    grp.add(art);
    scene.add(grp);
  }
  function plant(x, z, y = 0, scale = 1, potMat = M.pot) {
    const grp = new THREE.Group();
    grp.position.set(x, y, z);
    grp.scale.setScalar(scale);
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.085, 0.2, 18), potMat);
    pot.position.y = 0.1; grp.add(pot);
    const r = rng(Math.floor(x * 100 + z * 10));
    for (let i = 0; i < 9; i++) {
      const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.08 + r() * 0.06, 10, 8), r() < 0.5 ? M.leaf : M.leafLight);
      leaf.scale.y = 0.55;
      leaf.position.set((r() - 0.5) * 0.28, 0.25 + r() * 0.35, (r() - 0.5) * 0.28);
      grp.add(leaf);
    }
    scene.add(grp);
    return grp;
  }

  // ---------- shell: floors, ceilings, walls ----------
  floor(0, 3, 11, 10);
  floor(4.7, -0.5, 11, 3);
  floor(5.7, -6.5, 6.9, -0.5);
  ceiling(0, -0.5, 11, 10);
  ceiling(5.7, -6.5, 6.9, -0.5);
  ceiling(3.6, -1.5, 4.7, 3, H); // stairwell

  // West wall
  slab(-T, 0, 0, H, 3, 10, M.wall, true);
  // South (front) wall with two living-room windows and the entrance door
  const winY0 = 0.85, winY1 = 2.32;
  slab(0, 11, 0, H, 10, 10 + T, M.wall, false);
  block(0, 10, 11, 10 + T);
  // The windows and door are drawn just in front of this wall.
  // North wall of the living room (tiger painting wall), behind the Kallax
  slab(0, 3.6, 0, H, 3 - T, 3, M.wall, true);
  // Stairwell side walls (go below floor level so the stairs read as descending)
  slab(3.6 - T, 3.6, -2.8, H, -1.5, 3 - T, M.wall, true);
  slab(3.6, 4.7, -2.8, H, -1.5 - T, -1.5, M.wall, true);
  // Header over the stair opening
  slab(3.6, 4.7, 2.2, H, 2.85, 3, M.wall);
  // Partition between stairs and hallway wardrobes (macramé wall faces south)
  slab(4.7, 5.1, -2.8, H, -1.5, 3, M.wallCool, true);
  slab(5.1, 5.7, 0, H, -0.5, 0.2, M.wall, true);
  // Hallway walls
  slab(5.7 - T, 5.7, 0, H, -6.5, -0.5, M.wall, true);
  slab(6.9, 6.9 + T, 0, H, -6.5, 0, M.wall, true);
  slab(5.7, 6.9, 0, H, -6.5 - T, -6.5, M.wall, true);
  // Kitchen north wall and east (exterior) wall with the sink window
  slab(6.9, 11, 0, H, -0.5, 0, M.wall, true);
  slab(6.75, 7.0, 0, H, 0, 0.66, M.wall, true); // return beside the fridge
  slab(11, 11 + T, 0, H, 0, 10, M.wall, true);

  // Skirting
  skirting(0.006, 3, 0.006, 10);
  skirting(0, 9.994, 5.55, 9.994);
  skirting(6.65, 9.994, 10.4, 9.994);
  skirting(0, 3.006, 3.2, 3.006);
  skirting(10.994, 4.8, 10.994, 8.3);
  skirting(4.7, 3.006, 5.1, 3.006);
  skirting(5.706, -6.5, 5.706, 0.2);
  skirting(6.894, -6.5, 6.894, 0);

  // Bulkheads with cove lighting: along the front wall and the beam that
  // separates the living area from the kitchen / hallway.
  slab(0, 11, 2.45, H, 9.55, 10, M.ceiling);
  slab(0, 11, 2.45, H, 2.75, 3.25, M.ceiling);
  slab(0, 0.35, 2.45, H, 3.25, 9.55, M.ceiling);
  const glowStrip = (x, z, w, d, rot) => {
    const m = plane(w, d, M.glow, x, H - 0.004, z, Math.PI / 2, 0);
    m.rotation.z = rot;
    m.renderOrder = 2;
  };
  glowStrip(5.5, 9.0, 11, 1.1, Math.PI); // fades away from the front bulkhead
  glowStrip(5.5, 3.8, 11, 1.1, 0); // fades away from the beam
  glowStrip(0.9, 6.4, 6.3, 1.1, -Math.PI / 2);
  for (const z of [9.55, 3.25]) box(11, 0.012, 0.03, M.bulb, 5.5, 2.45, z + (z > 5 ? -0.015 : 0.015));
  box(0.03, 0.012, 6.3, M.bulb, 0.35, 2.45, 6.4);

  // ---------- living room ----------
  // Two large windows with cellular shades
  for (const [x0, x1] of [[0.4, 2.6], [2.8, 5.0]]) {
    const cx = (x0 + x1) / 2, w = x1 - x0;
    box(w, winY1 - winY0, 0.02, M.windowNight, cx, winY0, 9.99);
    box(w + 0.08, 0.05, 0.08, M.windowFrame, cx, winY0 - 0.05, 9.96);
    box(w + 0.08, 0.05, 0.06, M.windowFrame, cx, winY1, 9.97);
    box(0.05, winY1 - winY0, 0.06, M.windowFrame, x0 - 0.02, winY0, 9.97);
    box(0.05, winY1 - winY0, 0.06, M.windowFrame, x1 + 0.02, winY0, 9.97);
    const shade = plane(w - 0.04, 1.25, M.cellShade, cx, winY1 - 0.625, 9.93);
    shade.material.map.repeat.set(1, 1);
    box(w, 0.04, 0.05, M.white, cx, winY1 - 1.27, 9.93);
  }
  // L-shaped sofa: one leg under the windows, one along the west wall.
  function sofa(x0, z0, x1, z1, back, arms) {
    const grp = [];
    const seatH = 0.44, baseH = 0.12;
    const bx = (a0, a1, b0, b1, y0, y1, mat = M.fabric) => grp.push(slab(a0, a1, y0, y1, b0, b1, mat));
    bx(x0, x1, z0, z1, baseH, seatH - 0.08);
    const bd = 0.24;
    let sx0 = x0, sx1 = x1, sz0 = z0, sz1 = z1;
    if (back === 's') { bx(x0, x1, z1 - bd, z1, baseH, 0.86); sz1 -= bd; }
    if (back === 'w') { bx(x0, x0 + bd, z0, z1, baseH, 0.86); sx0 += bd; }
    for (const a of arms) {
      if (a === 'e') { bx(x1 - 0.18, x1, z0, z1, baseH, 0.62); sx1 -= 0.18; }
      if (a === 'n') { bx(x0, x1, z0, z0 + 0.18, baseH, 0.62); sz0 += 0.18; }
    }
    // seat cushions
    const along = back === 's' ? sx1 - sx0 : sz1 - sz0, n = Math.max(1, Math.round(along / 0.85));
    for (let i = 0; i < n; i++) {
      if (back === 's') {
        const a = sx0 + (along / n) * i;
        slab(a + 0.01, a + along / n - 0.01, seatH - 0.08, seatH + 0.04, sz0 + 0.02, sz1, M.fabric);
        slab(a + 0.02, a + along / n - 0.02, seatH + 0.02, 0.84, sz1 - 0.14, sz1, M.fabric);
      } else {
        const a = sz0 + (along / n) * i;
        slab(sx0, sx1 - 0.02, seatH - 0.08, seatH + 0.04, a + 0.01, a + along / n - 0.01, M.fabric);
        slab(sx0, sx0 + 0.14, seatH + 0.02, 0.84, a + 0.02, a + along / n - 0.02, M.fabric);
      }
    }
    for (const [lx, lz] of [[x0 + 0.08, z0 + 0.08], [x1 - 0.08, z0 + 0.08], [x0 + 0.08, z1 - 0.08], [x1 - 0.08, z1 - 0.08]]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.018, baseH, 8), M.oakLight);
      leg.position.set(lx, baseH / 2, lz); scene.add(leg);
    }
    block(x0, z0, x1, z1);
    contactShadow((x0 + x1) / 2, (z0 + z1) / 2, x1 - x0 + 0.35, z1 - z0 + 0.35);
  }
  sofa(0.95, 9.0, 4.85, 9.92, 's', ['e']);
  sofa(0.03, 5.4, 0.98, 9.92, 'w', ['n']);
  // Throw pillows
  const pillow = (x, z, ry, color, w = 0.45) => {
    const m = box(w, 0.4, 0.13, std({ color, roughness: 0.95 }), x, 0.5, z, { ry });
    m.rotation.x = -0.18;
    return m;
  };
  pillow(1.45, 9.55, 0.1, 0xe9e2d4);
  pillow(2.15, 9.55, -0.15, 0xd8d4cc);
  pillow(2.9, 9.55, 0.2, 0x41577e, 0.5);
  pillow(3.6, 9.55, -0.1, 0xefe8da);
  pillow(4.3, 9.55, 0.15, 0xc5641f);
  box(0.13, 0.4, 0.5, std({ color: 0x6b7686, roughness: 0.95 }), 0.4, 0.5, 8.7).rotation.z = -0.18;
  box(0.13, 0.4, 0.5, std({ color: 0xece4d6, roughness: 0.95 }), 0.4, 0.5, 7.6).rotation.z = -0.18;
  // Knitted throw draped over the sofa
  box(0.9, 0.05, 0.75, std({ color: 0xd9c7b0, roughness: 1 }), 1.55, 0.44, 9.4, { ry: 0.2 });

  // Round wall shelf with succulents above the sofa corner
  {
    const grp = new THREE.Group();
    grp.position.set(0.12, 1.9, 9.25);
    grp.rotation.y = Math.PI / 2;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.03, 10, 40), M.oakLight);
    grp.add(ring);
    const back = new THREE.Mesh(new THREE.CircleGeometry(0.4, 40), std({ color: 0xe8dcc6, roughness: 0.9 }));
    back.position.z = -0.08; grp.add(back);
    for (const y of [-0.2, 0.05]) {
      const s = new THREE.Mesh(shared, M.oakLight); s.scale.set(0.74, 0.02, 0.16); s.position.set(0, y, 0); grp.add(s);
      for (let i = -2; i <= 2; i++) {
        const p = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.03, 0.07, 10), i % 2 ? M.terracotta : M.pot);
        p.position.set(i * 0.13, y + 0.045, 0); grp.add(p);
        const l = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 6), M.leafLight);
        l.position.set(i * 0.13, y + 0.1, 0); grp.add(l);
      }
    }
    scene.add(grp);
  }

  // North wall: tiger painting, wooden lattice side table, rocking chair, Kallax
  framedArt(loadArt('textures/painting-tiger.jpg'), 1.55, 1.55, 3.0, 0.55, 0.75, 's');
  framedArt(loadArt('textures/painting-turtle.jpg'), 2.75, 1.65, 3.0, 0.5, 0.82, 's', std({ color: 0x5a7a9a, roughness: 0.4, metalness: 0.5 }));
  box(0.5, 0.5, 0.5, M.lattice, 0.75, 0, 3.32, { collide: true });
  contactShadow(0.75, 3.35, 0.8, 0.8);
  {
    // Rocking armchair: wooden frame + grey cushions
    const cx = 2.0, cz = 3.75;
    slab(cx - 0.33, cx + 0.33, 0.36, 0.46, cz - 0.3, cz + 0.32, M.greyFabric);
    const backR = box(0.62, 0.55, 0.1, M.greyFabric, cx, 0.5, cz - 0.3);
    backR.rotation.x = -0.18;
    for (const sx of [-0.36, 0.36]) {
      slab(cx + sx - 0.025, cx + sx + 0.025, 0.6, 0.64, cz - 0.3, cz + 0.32, M.oakLight);
      for (const sz of [-0.25, 0.25]) box(0.04, 0.6, 0.04, M.oakLight, cx + sx, 0.04, cz + sz);
      const rocker = new THREE.Mesh(new THREE.TorusGeometry(0.9, 0.018, 6, 30, 0.75), M.oakLight);
      rocker.position.set(cx + sx, 0.92, cz);
      rocker.rotation.set(0, Math.PI / 2, -Math.PI / 2 - 0.375);
      scene.add(rocker);
    }
    block(cx - 0.4, cz - 0.4, cx + 0.4, cz + 0.4);
    contactShadow(cx, cz, 1, 1.1);
  }
  {
    // White Kallax shelving unit used as a divider beside the stairs.
    const x0 = 3.18, x1 = 3.58, z0 = 3.0, z1 = 4.5, hTop = 1.14;
    slab(x0, x1, 0, hTop, z0, z1, M.white, true);
    const r = rng(5);
    const cols = 4, rows = 3, cw = (z1 - z0) / cols, rh = hTop / rows;
    for (let c = 0; c < cols; c++) for (let rr = 0; rr < rows; rr++) {
      const zc = z0 + cw * (c + 0.5), yc = rh * rr;
      slab(x0 - 0.001, x1 - 0.03, yc + 0.025, yc + rh - 0.015, zc - cw / 2 + 0.02, zc + cw / 2 - 0.02, std({ color: 0xd8d6d0, roughness: 0.9 }));
      if (r() < 0.45) {
        slab(x0 - 0.01, x1 - 0.06, yc + 0.03, yc + rh - 0.04, zc - cw / 2 + 0.04, zc + cw / 2 - 0.04, M.navy);
      } else {
        let z = zc - cw / 2 + 0.04;
        while (z < zc + cw / 2 - 0.06) {
          const bw = 0.025 + r() * 0.03;
          const col = new THREE.Color().setHSL(0.05 + r() * 0.6, 0.25 + r() * 0.3, 0.3 + r() * 0.4);
          slab(x0 + 0.02, x1 - 0.06, yc + 0.03, yc + 0.03 + rh * (0.6 + r() * 0.3), z, z + bw, std({ color: col, roughness: 0.8 }));
          z += bw + 0.004;
        }
      }
    }
    plant(3.38, 3.35, hTop, 1.3, std({ color: 0x2f6f8f, roughness: 0.5 }));
    // Small framed line drawing on top of the shelf
    const fd = box(0.03, 0.3, 0.36, M.black, 3.42, hTop, 3.95);
    fd.rotation.z = 0.08;
    box(0.005, 0.26, 0.32, M.white, 3.4, hTop + 0.02, 3.95).rotation.z = 0.08;
    contactShadow(3.38, 3.75, 0.7, 1.8);
  }
  // Track light over the sofa
  function track(x0, z0, x1, z1, n) {
    const len = Math.hypot(x1 - x0, z1 - z0), ang = Math.atan2(z1 - z0, x1 - x0);
    box(len, 0.03, 0.035, M.plasticWhite, (x0 + x1) / 2, H - 0.03, (z0 + z1) / 2, { ry: -ang });
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n, x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t;
      box(0.02, 0.07, 0.02, M.plasticWhite, x, H - 0.1, z);
      const head = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.12, 14), M.plasticWhite);
      head.position.set(x, H - 0.14, z);
      head.rotation.z = 0.6; head.rotation.y = -ang;
      scene.add(head);
      const lens = new THREE.Mesh(new THREE.CircleGeometry(0.035, 14), M.bulb);
      lens.position.set(x - 0.035, H - 0.18, z);
      lens.rotation.x = Math.PI / 2;
      scene.add(lens);
    }
  }
  track(1.7, 3.6, 1.7, 8.6, 4);
  track(0.8, 3.7, 4.2, 3.7, 4);
  track(10.3, 5.8, 10.3, 9.6, 4);

  // ---------- entrance ----------
  {
    const dx0 = 5.6, dx1 = 6.6, dh = 2.12, cx = (dx0 + dx1) / 2;
    box(dx1 - dx0, dh, 0.06, M.doorGrey, cx, 0, 9.96);
    box(dx1 - dx0 + 0.12, 0.06, 0.08, M.windowFrame, cx, dh, 9.96);
    box(0.06, dh, 0.08, M.windowFrame, dx0 - 0.03, 0, 9.96);
    box(0.06, dh, 0.08, M.windowFrame, dx1 + 0.03, 0, 9.96);
    handle(dx1 - 0.1, 1.05, 9.9, 0.16, 'x', M.steel);
    box(0.06, 0.18, 0.02, M.steel, dx1 - 0.08, 0.95, 9.925);
    // Photo collage (abstract snapshots) on the inside of the door
    const r = rng(41);
    for (let i = 0; i < 46; i++) {
      const w = 0.07 + r() * 0.06, h = 0.06 + r() * 0.05;
      const x = dx0 + 0.12 + r() * 0.76, y = 0.75 + r() * 1.2;
      const shade = 0.15 + r() * 0.7;
      const mat = std({ color: new THREE.Color(shade * 0.9, shade * 0.88, shade * (0.85 + r() * 0.3)), roughness: 0.6 });
      box(w, h, 0.004, mat, x, y, 9.927 - i * 0.0002).rotation.z = (r() - 0.5) * 0.4;
    }
    // Entry wall: fuse-box cover, intercom, mirror with checkered frame
    box(0.36, 0.5, 0.025, M.white, 7.4, 1.55, 9.985);
    box(0.09, 0.12, 0.02, std({ color: 0x9a9690, roughness: 0.5, metalness: 0.5 }), 7.35, 1.2, 9.985);
    box(0.36, 0.36, 0.025, std({ color: 0x2d2d2d }), 8.05, 1.45, 9.985);
    box(0.28, 0.28, 0.03, std({ color: 0x9fb0bc, roughness: 0.05, metalness: 0.9 }), 8.05, 1.49, 9.98);
    box(0.1, 0.17, 0.02, M.white, 4.98 + 0.7, 1.05, 9.99);
    // Bean bag
    const bag = new THREE.Mesh(new THREE.SphereGeometry(0.6, 24, 16), std({ color: 0x1e3a78, roughness: 0.95 }));
    bag.scale.set(1.1, 0.28, 0.85);
    bag.position.set(7.0, 0.12, 9.05);
    scene.add(bag);
    block(6.4, 8.6, 7.6, 9.5);
    contactShadow(7, 9.05, 1.6, 1.3);
    // Slippers by the door
    box(0.1, 0.04, 0.26, M.black, 5.0, 0, 9.65, { ry: 0.3 });
    box(0.1, 0.04, 0.26, M.black, 5.15, 0, 9.7, { ry: 0.1 });
  }

  // ---------- dining ----------
  {
    const cx = 8.15, cz = 7.55;
    const top = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 0.04, 48), M.oak);
    top.scale.set(1.05, 1, 0.55);
    top.position.set(cx, 0.74, cz);
    scene.add(top);
    // Black arched base
    for (const s of [-1, 1]) {
      const arc = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.025, 8, 24, Math.PI), M.black);
      arc.position.set(cx + s * 0.55, 0.15, cz);
      arc.scale.y = 1.05;
      scene.add(arc);
    }
    box(1.9, 0.05, 0.08, M.black, cx, 0.66, cz);
    box(0.06, 0.05, 0.9, M.black, cx - 0.9, 0.66, cz);
    box(0.06, 0.05, 0.9, M.black, cx + 0.9, 0.66, cz);
    block(cx - 1.0, cz - 0.5, cx + 1.0, cz + 0.5);
    contactShadow(cx, cz, 2.6, 1.6);
    const chair = (x, z, ry) => {
      const g = new THREE.Group();
      g.position.set(x, 0, z); g.rotation.y = ry;
      const seat = new THREE.Mesh(shared, M.teal); seat.scale.set(0.46, 0.06, 0.44); seat.position.y = 0.47; g.add(seat);
      const back = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.38, 20, 1, true, -1.1, 2.2), M.teal);
      back.material.side = THREE.DoubleSide;
      back.position.set(0, 0.7, 0.05); back.rotation.y = Math.PI; g.add(back);
      for (const [lx, lz] of [[-0.18, -0.17], [0.18, -0.17], [-0.18, 0.17], [0.18, 0.17]]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.47, 6), M.black);
        leg.position.set(lx, 0.235, lz); leg.rotation.x = lz * 0.4; g.add(leg);
      }
      scene.add(g);
      // A chair leans back 0.25 m from the table edge; its back is at local +z.
      block(x - 0.26, z - 0.26, x + 0.26, z + 0.26);
    };
    for (const dx of [-0.55, 0.55]) {
      chair(cx + dx, cz - 0.72, Math.PI); // north side, facing south
      chair(cx + dx, cz + 0.72, 0); // south side, facing north
    }
    chair(cx - 1.32, cz, Math.PI / 2);
    chair(cx + 1.32, cz, -Math.PI / 2);
    // Laptop and water bottle on the table
    box(0.32, 0.015, 0.22, std({ color: 0xb6b8bc, metalness: 0.7, roughness: 0.3 }), cx - 0.3, 0.76, cz - 0.05, { ry: 0.2 });
    const bottle = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.24, 16), std({ color: 0x3f87b5, roughness: 0.3, metalness: 0.4 }));
    bottle.position.set(cx + 0.35, 0.88, cz + 0.1); scene.add(bottle);
  }
  // Split AC unit above the dining area
  box(0.24, 0.3, 1.0, M.plasticWhite, 10.87, 2.08, 7.0);
  box(0.02, 0.012, 0.9, std({ color: 0x9aa0a6 }), 10.75, 2.12, 7.0);
  // Built-in white coat wardrobe in the corner by the entrance
  {
    const x0 = 10.4, x1 = 11, z0 = 8.3, z1 = 9.95;
    slab(x0, x1, 0, 2.38, z0, z1, M.white, true);
    const n = 3, w = (z1 - z0) / n;
    for (let i = 0; i < n; i++) {
      doorPanel('w', z0 + w * i, z0 + w * (i + 1), 0.02, 2.36, x0, M.whiteGloss, 0.02);
      const k = new THREE.Mesh(new THREE.SphereGeometry(0.022, 10, 8), std({ color: 0xa6c48a, roughness: 0.5 }));
      k.position.set(x0 - 0.04, 1.15, z0 + w * (i + (i % 2 ? 0.12 : 0.88)));
      scene.add(k);
    }
    slab(x0, x1, 2.38, H, z0, z1, M.wall);
    // Thermostat and fuse panel on the return wall
    box(0.1, 0.1, 0.02, std({ color: 0xc9c2b4, metalness: 0.4, roughness: 0.4 }), 10.25, 1.4, 9.99);
  }

  // ---------- kitchen ----------
  // Bar counter: white peninsula with a glass-topped oak breakfast bar.
  {
    const x0 = 8.35, x1 = 11, z0 = 4.15, z1 = 4.8;
    slab(x0, x1, 0, 0.88, z0, z1, M.white, true);
    for (let i = 0; i < 3; i++) {
      const a = 8.9 + i * 0.66;
      doorPanel('n', a, a + 0.6, 0.08, 0.44, z0, M.creamShaker);
      doorPanel('n', a, a + 0.6, 0.46, 0.86, z0, M.creamShaker);
      handle(a + 0.3, 0.8, z0 - 0.035, 0.16, 'x', M.brass);
      handle(a + 0.3, 0.38, z0 - 0.035, 0.16, 'x', M.brass);
    }
    slab(x0 - 0.04, x1, 0.88, 0.92, z0 - 0.02, z1, M.counter);
    slab(x0 - 0.04, x0 + 0.01, 0, 0.92, z0 - 0.02, z1, M.counter); // waterfall end
    // Induction hob and a pan
    slab(9.45, 10.05, 0.92, 0.926, z0 + 0.06, z0 + 0.56, M.darkGlass);
    const pan = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.1, 0.08, 20), std({ color: 0x3a3b3d, roughness: 0.6 }));
    pan.position.set(9.6, 0.97, 4.45); scene.add(pan);
    box(0.2, 0.02, 0.03, M.black, 9.78, 0.98, 4.45);
    // Breakfast bar on the dining side
    slab(8.25, 11, 1.02, 1.07, 4.8, 5.32, M.oakLight);
    slab(8.25, 11, 1.07, 1.078, 4.8, 5.32, M.glass);
    slab(8.25, 8.3, 0, 1.02, 4.8, 5.32, M.oakLight); // oak leg at the open end
    slab(8.3, 11, 0, 1.02, 4.8, 4.86, M.white);
    block(8.25, 4.8, 11, 5.32);
    contactShadow(9.7, 4.9, 3.2, 1.3);
    // Stools
    const stool = (x) => {
      const z = 5.62;
      box(0.42, 0.06, 0.4, M.navy, x, 0.68, z);
      const back = box(0.4, 0.34, 0.05, M.navy, x, 0.76, z + 0.2);
      back.rotation.x = 0.15;
      for (const [lx, lz] of [[-0.17, -0.16], [0.17, -0.16], [-0.17, 0.16], [0.17, 0.16]]) box(0.022, 0.68, 0.022, M.black, x + lx, 0, z + lz);
      box(0.36, 0.02, 0.02, M.black, x, 0.28, z - 0.16);
      block(x - 0.22, z - 0.22, x + 0.22, z + 0.22);
    };
    [8.75, 9.4, 10.05, 10.65].forEach(stool);
    // Plants and a framed picture at the wall end of the bar
    plant(10.75, 5.1, 1.078, 0.9);
    plant(10.5, 5.15, 1.078, 0.6, M.terracotta);
    framedArt(canvasTex(128, 160, (g, w, h) => {
      g.fillStyle = '#b8c8d8'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#5f7aa0'; g.fillRect(20, 20, w - 40, h - 70);
      g.fillStyle = '#e9e2d0'; g.fillRect(40, 40, w - 80, h - 100);
    }), 10.99, 1.68, 4.55, 0.26, 0.32, 'w', std({ color: 0x8aa0c0, roughness: 0.6 }));
    // Pendants
    for (const x of [8.95, 9.75, 10.55]) {
      const yb = 1.82;
      const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.003, H - yb - 0.3, 4), M.black);
      cord.position.set(x, (H + yb + 0.3) / 2, 5.05); scene.add(cord);
      const shadeG = new THREE.LatheGeometry([
        new THREE.Vector2(0.03, 0.3), new THREE.Vector2(0.09, 0.28), new THREE.Vector2(0.13, 0.18),
        new THREE.Vector2(0.15, 0.04), new THREE.Vector2(0.155, 0),
      ], 28);
      const s = new THREE.Mesh(shadeG, M.amberGlass);
      s.position.set(x, yb, 5.05); s.renderOrder = 3; scene.add(s);
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.035, 12, 10), M.bulb);
      b.scale.y = 1.6; b.position.set(x, yb + 0.12, 5.05); scene.add(b);
      box(0.12, 0.015, 0.12, M.steel, x, H - 0.015, 5.05);
    }
  }
  // Sink run along the east wall, with the zebra-blind window above.
  {
    const x0 = 10.38, x1 = 11, z0 = 0.62, z1 = 4.15;
    slab(x0, x1, 0, 0.88, z0, z1, M.white, true);
    for (let z = 0.66; z < 3.4; z += 0.6) {
      doorPanel('w', z, z + 0.58, 0.08, 0.36, x0, M.creamShaker);
      doorPanel('w', z, z + 0.58, 0.38, 0.62, x0, M.creamShaker);
      doorPanel('w', z, z + 0.58, 0.64, 0.86, x0, M.creamShaker);
      for (const y of [0.3, 0.55, 0.8]) handle(x0 - 0.035, y, z + 0.29, 0.16, 'z', M.brass);
    }
    // Dishwasher
    doorPanel('w', 3.5, 4.12, 0.08, 0.86, x0, M.white, 0.03);
    box(0.02, 0.03, 0.5, std({ color: 0x9a9a9a }), x0 - 0.03, 0.8, 3.81);
    slab(x0 - 0.03, x1, 0.88, 0.92, z0, z1, M.counter);
    // Sink + faucet
    slab(x0 + 0.08, x1 - 0.08, 0.905, 0.925, 2.3, 2.95, std({ color: 0xd9d2c3, roughness: 0.4 }));
    const tap = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.012, 8, 16, Math.PI), M.steel);
    tap.position.set(10.88, 1.02, 2.62); tap.rotation.y = Math.PI / 2; tap.scale.y = 1.4; scene.add(tap);
    box(0.03, 0.12, 0.03, M.steel, 10.88, 0.92, 2.72);
    // Backsplash + window
    slab(10.98, 11, 0.92, 1.15, z0, z1, M.counter);
    box(0.02, 1.15, 2.0, M.windowNight, 10.995, 1.15, 2.6);
    box(0.05, 1.08, 1.98, M.zebra, 10.96, 1.2, 2.6);
    box(0.08, 0.06, 2.1, M.windowFrame, 10.96, 1.13, 2.6);
    box(0.09, 0.08, 2.08, M.white, 10.95, 2.28, 2.6);
    // Countertop clutter: kettle, jars, paper towel
    const jar = (x, z, h, c) => { const j = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, h, 14), std({ color: c, roughness: 0.3 })); j.position.set(x, 0.92 + h / 2, z); scene.add(j); };
    jar(10.85, 1.5, 0.2, 0x9a6b43); jar(10.85, 1.65, 0.24, 0xe9e5dc); jar(10.8, 1.25, 0.16, 0xd9622b);
    // Wall clock
    const clock = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.03, 32), M.oakLight);
    clock.rotation.z = Math.PI / 2; clock.position.set(10.98, 1.95, 1.2); scene.add(clock);
    const face = new THREE.Mesh(new THREE.CircleGeometry(0.15, 32), M.white);
    face.rotation.y = -Math.PI / 2; face.position.set(10.96, 1.95, 1.2); scene.add(face);
    box(0.004, 0.1, 0.01, M.black, 10.955, 1.95, 1.2).rotation.x = 0.6;
    box(0.004, 0.07, 0.01, M.black, 10.954, 1.95, 1.2).rotation.x = -1.4;
  }
  // Tall units along the north wall: fridge, double oven, pantry, corner.
  {
    const zf = 0.64; // front plane
    // Fridge bay
    slab(7.0, 8.05, 1.86, H, 0, zf, M.white);
    doorPanel('s', 7.0, 8.05, 1.88, 2.62, zf, M.creamShaker);
    handle(7.52, 1.98, zf + 0.035, 0.28, 'x', M.brass);
    slab(7.04, 8.01, 0, 1.82, 0.02, zf - 0.02, M.steel, true);
    slab(7.04, 7.52, 0.6, 1.82, zf - 0.02, zf + 0.005, M.steel);
    slab(7.53, 8.01, 0.6, 1.82, zf - 0.02, zf + 0.005, M.steel);
    slab(7.04, 8.01, 0.04, 0.58, zf - 0.02, zf + 0.01, M.steel);
    slab(7.18, 7.38, 1.05, 1.4, zf + 0.005, zf + 0.012, M.darkGlass); // water dispenser
    for (const x of [7.49, 7.56]) handle(x, 1.2, zf + 0.04, 0.6, 'y', M.steel);
    handle(7.52, 0.5, zf + 0.04, 0.5, 'x', M.steel);
    // Magnets / photos on the fridge
    const r = rng(77);
    for (let i = 0; i < 26; i++) {
      const x = 7.1 + r() * 0.85, y = 0.95 + r() * 0.75;
      if (Math.abs(x - 7.28) < 0.12 && y < 1.42) continue;
      const c = new THREE.Color().setHSL(r(), 0.35 + r() * 0.3, 0.4 + r() * 0.35);
      box(0.06 + r() * 0.05, 0.07 + r() * 0.05, 0.003, std({ color: c, roughness: 0.6 }), x, y, zf + 0.008);
    }
    // Oven column
    slab(8.05, 8.75, 0, H, 0, zf, M.white, true);
    doorPanel('s', 8.05, 8.75, 0.06, 0.52, zf, M.creamShaker);
    slab(8.08, 8.72, 0.54, 0.98, zf, zf + 0.02, M.steel);
    slab(8.12, 8.68, 0.58, 0.88, zf + 0.02, zf + 0.025, M.darkGlass);
    slab(8.08, 8.72, 1.0, 1.62, zf, zf + 0.02, M.steel);
    slab(8.12, 8.68, 1.04, 1.48, zf + 0.02, zf + 0.025, M.darkGlass);
    slab(8.3, 8.5, 1.52, 1.58, zf + 0.02, zf + 0.026, std({ color: 0x3a0806, emissive: 0xc0281a, emissiveIntensity: 0.6 }));
    handle(8.4, 1.5, zf + 0.05, 0.5, 'x', M.steel);
    doorPanel('s', 8.05, 8.75, 1.64, 1.98, zf, M.creamShaker);
    doorPanel('s', 8.05, 8.75, 2.0, 2.62, zf, M.creamShaker);
    handle(8.4, 1.72, zf + 0.035, 0.18, 'x', M.brass);
    handle(8.4, 2.08, zf + 0.035, 0.18, 'x', M.brass);
    // Pantry
    slab(8.75, 9.45, 0, H, 0, zf, M.white, true);
    doorPanel('s', 8.75, 9.45, 0.06, 1.0, zf, M.creamShaker);
    doorPanel('s', 8.75, 9.45, 1.02, 1.98, zf, M.creamShaker);
    doorPanel('s', 8.75, 9.45, 2.0, 2.62, zf, M.creamShaker);
    handle(8.83, 1.0, zf + 0.035, 0.32, 'y', M.brass);
    handle(9.1, 2.08, zf + 0.035, 0.18, 'x', M.brass);
    // Corner: base cabinet, microwave, upper cabinet
    slab(9.45, 11, 0, 0.88, 0, zf, M.white, true);
    for (let x = 9.47; x < 10.3; x += 0.45) {
      doorPanel('s', x, x + 0.44, 0.08, 0.86, zf, M.creamShaker);
      handle(x + 0.22, 0.78, zf + 0.035, 0.16, 'x', M.brass);
    }
    slab(9.45, 11, 0.88, 0.92, 0, zf + 0.02, M.counter);
    slab(9.5, 10.05, 0.92, 1.22, 0.1, 0.5, M.black);
    slab(9.55, 9.9, 0.96, 1.18, 0.5, 0.505, M.darkGlass);
    slab(9.45, 11, 1.48, H, 0, 0.38, M.white);
    doorPanel('s', 9.45, 10.2, 1.48, 2.0, 0.38, M.creamShaker);
    doorPanel('s', 9.45, 10.2, 2.02, 2.62, 0.38, M.creamShaker);
    doorPanel('s', 10.2, 11, 2.02, 2.62, 0.38, M.creamShaker);
    handle(9.82, 1.56, 0.42, 0.18, 'x', M.brass);
    // Crown filler
    slab(7.0, 9.45, 2.62, H, zf - 0.02, zf, M.white);
  }
  // Blue-grey island with three deep drawers
  {
    const x0 = 7.35, x1 = 8.4, z0 = 1.95, z1 = 3.0;
    slab(x0, x1, 0.06, 0.88, z0, z1, std({ color: 0x5f6c86, roughness: 0.6 }), true);
    slab(x0 + 0.03, x1 - 0.03, 0, 0.06, z0 + 0.03, z1 - 0.03, M.oak);
    for (const [y0, y1] of [[0.07, 0.34], [0.36, 0.62], [0.64, 0.87]]) {
      doorPanel('s', x0, x1, y0, y1, z1, M.blueShaker, 0.025);
      handle((x0 + x1) / 2, y1 - 0.07, z1 + 0.04, 0.24, 'x', M.brass);
      doorPanel('w', z0, z1, y0, y1, x0, M.blueShaker, 0.025);
      doorPanel('n', x0, x1, y0, y1, z0, M.blueShaker, 0.025);
    }
    slab(x0 - 0.04, x1 + 0.3, 0.88, 0.92, z0 - 0.04, z1 + 0.04, M.counter);
    block(x0 - 0.04, z0 - 0.04, x1 + 0.3, z1 + 0.04);
    // Fruit bowl and water bottles
    const bowl = new THREE.Mesh(new THREE.SphereGeometry(0.17, 20, 10, 0, Math.PI * 2, Math.PI * 0.62, Math.PI * 0.38), std({ color: 0x8fb5b0, roughness: 0.4, side: THREE.DoubleSide }));
    bowl.position.set(8.2, 1.05, 2.4); scene.add(bowl);
    for (let i = 0; i < 5; i++) {
      const a = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8), std({ color: [0x9b2335, 0xc9a24a, 0x8a2a2a, 0xe0c060, 0x6a8a30][i], roughness: 0.5 }));
      a.position.set(8.2 + Math.cos(i * 1.3) * 0.07, 0.98, 2.4 + Math.sin(i * 1.3) * 0.08); scene.add(a);
    }
    for (let i = 0; i < 4; i++) {
      const b = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.26, 12), M.glass);
      b.position.set(7.55 + (i % 2) * 0.08, 1.05, 2.75 + Math.floor(i / 2) * 0.08); scene.add(b);
    }
    // Pedal bin beside the island
    box(0.3, 0.62, 0.22, M.steel, 8.85, 0, 2.6, { collide: true });
    contactShadow(7.9, 2.5, 1.7, 1.6);
  }
  for (const x of [7.6, 8.9, 10.1]) for (const z of [1.25, 3.55]) downlight(x, z);

  // ---------- hallway & storage ----------
  {
    // Blue beadboard wardrobes facing the hallway
    const xf = 5.7, z0 = 0.2, z1 = 3.0;
    slab(5.1, xf, 0, H, z0, z1, M.white, true);
    const n = 4, w = (z1 - z0) / n;
    for (let i = 0; i < n; i++) {
      const a = z0 + w * i;
      doorPanel('e', a, a + w, 0.04, 1.95, xf, M.beadBlue, 0.025);
      doorPanel('e', a, a + w, 1.97, 2.7, xf, M.beadBlue, 0.025);
      const hz = a + (i % 2 ? 0.06 : w - 0.06);
      handle(xf + 0.045, 1.05, hz, 0.3, 'y', M.brass);
      handle(xf + 0.045, 2.2, hz, 0.22, 'y', M.brass);
    }
    // Macramé ring and light switch on the partition wall facing the living room
    plane(0.5, 0.5, M.macrame, 4.9, 1.65, 3.006).renderOrder = 2;
    box(0.13, 0.08, 0.015, M.white, 4.98, 1.15, 3.008);
    // Painting in the corridor
    framedArt(canvasTex(160, 220, (g, w, h) => {
      const grd = g.createLinearGradient(0, 0, 0, h);
      grd.addColorStop(0, '#8fa4b8'); grd.addColorStop(0.6, '#c9b892'); grd.addColorStop(1, '#6f6a50');
      g.fillStyle = grd; g.fillRect(0, 0, w, h);
      g.fillStyle = 'rgba(60,70,60,0.6)'; g.fillRect(60, 60, 40, 120);
    }), 5.72, 1.6, -1.2, 0.35, 0.48, 'e');
    // Bedroom / bathroom doors (closed: these rooms were not photographed)
    const hallDoor = (face, a, xOrZ) => {
      const w = 0.82, h = 2.08;
      if (face === 'e' || face === 'w') {
        const sgn = face === 'e' ? 1 : -1;
        box(0.04, h, w, M.hallDoor, xOrZ + sgn * 0.02, 0, a);
        box(0.05, 0.05, w + 0.1, M.trim, xOrZ + sgn * 0.025, h, a);
        box(0.05, h, 0.05, M.trim, xOrZ + sgn * 0.025, 0, a - w / 2 - 0.025);
        box(0.05, h, 0.05, M.trim, xOrZ + sgn * 0.025, 0, a + w / 2 + 0.025);
        handle(xOrZ + sgn * 0.07, 1.0, a + w / 2 - 0.1, 0.12, 'z', M.steel);
      } else {
        box(w, h, 0.04, M.hallDoor, a, 0, xOrZ + 0.02);
        box(w + 0.1, 0.05, 0.05, M.trim, a, h, xOrZ + 0.025);
        handle(a + w / 2 - 0.1, 1.0, xOrZ + 0.07, 0.12, 'x', M.steel);
      }
    };
    hallDoor('e', -2.6, 5.7);
    hallDoor('e', -5.2, 5.7);
    hallDoor('w', -1.9, 6.9);
    hallDoor('w', -4.4, 6.9);
    hallDoor('s', 6.3, -6.5);
    for (const z of [-0.9, -3.1, -5.4]) downlight(6.3, z);
    downlight(6.3, 1.6);
  }

  // ---------- stairs down ----------
  {
    const x0 = 3.6, x1 = 4.7, rise = 0.172, run = 0.27;
    slab(x0, x1, 0, 0.012, 2.9, 3.4, M.travertine);
    for (let i = 0; i < 14; i++) {
      const top = -rise * (i + 1), zf = 2.9 - run * i;
      slab(x0, x1, top - 0.04, top, zf - run, zf, M.travertine);
      slab(x0, x1, top, top + rise, zf - 0.02, zf, std({ color: 0xd9d0bd, roughness: 0.7 }));
    }
    slab(x0, x1, -2.8, -2.41, -1.5, 0, M.stairDark);
    block(x0, -1.5, x1, 2.88);
    light(4.15, 0.6, 1.4, 2.5, 5, 0xffe2bc);
    // Handrail on the stairwell wall
    const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 4.4, 10), M.oak);
    rail.rotation.x = Math.atan2(rise, run) - Math.PI / 2;
    rail.position.set(x0 + 0.06, -1.05, 1.0);
    scene.add(rail);
  }

  // ---------- lighting ----------
  scene.add(new THREE.HemisphereLight(0xfff3e2, 0x8a6a48, 0.55));
  light(2.6, 2.35, 6.4, 7, 9);
  light(1.0, 2.35, 4.6, 2.5, 5);
  light(3.2, 2.35, 9.0, 3, 6);
  light(8.2, 2.35, 7.6, 6, 8);
  light(9.7, 1.6, 5.05, 2.2, 4, 0xffc27a);
  light(8.6, 2.5, 2.0, 7, 7, 0xfff0dc);
  light(6.3, 2.5, -1.2, 2.5, 5, 0xfff0dc);
  light(6.3, 2.5, -4.6, 1.4, 4, 0xfff0dc);
  light(5.9, 2.4, 4.6, 3, 6);

  return { colliders, walkable };
}

// Named viewpoints, room zones and the floor plan outline for the minimap.
export const VIEWPOINTS = [
  { id: 'living', name: 'Living Room', x: 5.0, z: 5.2, look: [1.5, 8.5] },
  { id: 'dining', name: 'Dining Area', x: 6.0, z: 6.4, look: [10.5, 8.2] },
  { id: 'kitchen', name: 'Kitchen', x: 7.0, z: 4.3, look: [9.6, 0.6] },
  { id: 'entry', name: 'Entrance', x: 6.1, z: 9.0, look: [6.2, 3.5] },
  { id: 'hall', name: 'Hallway', x: 6.25, z: 4.4, look: [6.3, -5] },
  { id: 'stairs', name: 'Staircase', x: 5.4, z: 5.3, look: [4.1, 2.2] },
];

export const ZONES = [
  { name: 'Entrance', rect: [5.0, 8.4, 7.3, 10] },
  { name: 'Staircase', rect: [3.6, 2.6, 4.7, 3.6] },
  { name: 'Hallway', rect: [5.7, -6.5, 6.9, 0] },
  { name: 'Hallway', rect: [4.7, 0, 7.2, 3.6] },
  { name: 'Kitchen', rect: [6.9, 0, 11, 4.9] },
  { name: 'Dining Area', rect: [6.0, 4.9, 11, 10] },
  { name: 'Living Room', rect: [0, 3, 6.0, 10] },
];

// Outline polygons used to draw the minimap.
export const PLAN = {
  bounds: [-0.3, -6.8, 11.3, 10.3],
  floors: [[0, 3, 11, 10], [4.7, 0, 11, 3], [5.7, -6.5, 6.9, 0], [3.6, -1.5, 4.7, 3]],
};
