import * as THREE from 'three';
import { RoomEnvironment } from './vendor/RoomEnvironment.js';
import { buildWorld, VIEWPOINTS, ZONES, PLAN, H } from './world.js';
import { CONFIG } from './config.js';

const EYE = 1.6;
const RADIUS = 0.22;
const WALK = 1.6; // m/s
const RUN = 3.0;

const $ = (id) => document.getElementById(id);
const canvas = $('scene');
const isTouch = matchMedia('(pointer: coarse)').matches;

// ---------- renderer / scene ----------
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, isTouch ? 1.5 : 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x15130f);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.32;

const camera = new THREE.PerspectiveCamera(isTouch ? 75 : 68, 1, 0.05, 60);
camera.rotation.order = 'YXZ';

const { colliders, walkable } = buildWorld(scene, renderer);

// ---------- player state ----------
const player = { x: 0, z: 0, yaw: 0, pitch: -0.05 };
const yawTo = (dx, dz) => Math.atan2(-dx, -dz);

function blocked(x, z) {
  for (const [x0, z0, x1, z1] of colliders) {
    const cx = Math.max(x0, Math.min(x, x1)), cz = Math.max(z0, Math.min(z, z1));
    if ((x - cx) ** 2 + (z - cz) ** 2 < RADIUS * RADIUS) return true;
  }
  return false;
}
// Move with wall sliding. Returns the distance actually travelled.
function moveBy(dx, dz) {
  const ox = player.x, oz = player.z;
  // Sub-step so fast moves can't tunnel through thin walls.
  const steps = Math.ceil(Math.hypot(dx, dz) / 0.08) || 1;
  for (let i = 0; i < steps; i++) {
    if (!blocked(player.x + dx / steps, player.z)) player.x += dx / steps;
    if (!blocked(player.x, player.z + dz / steps)) player.z += dz / steps;
  }
  return Math.hypot(player.x - ox, player.z - oz);
}

function zoneAt(x, z) {
  for (const zn of ZONES) {
    const [x0, z0, x1, z1] = zn.rect;
    if (x >= x0 && x <= x1 && z >= z0 && z <= z1) return zn.name;
  }
  return '';
}

// ---------- input ----------
const keys = new Set();
let glide = null; // { x, z } target for click-to-walk
const joy = { x: 0, y: 0 };

addEventListener('keydown', (e) => {
  if (e.target.closest && e.target.closest('input, textarea')) return;
  const k = e.key.toLowerCase();
  if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'shift', 'q', 'e'].includes(k)) {
    keys.add(k);
    glide = null;
    if (k.startsWith('arrow')) e.preventDefault();
  }
  if (k === 'h' || k === '?') toggleHelp();
  if (k === 'm') $('minimap-wrap').classList.toggle('collapsed');
  if (k === 'escape') toggleHelp(false);
});
addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
addEventListener('blur', () => keys.clear());

// Drag to look (grab-the-scene style), tap/click on the floor to walk there.
const raycaster = new THREE.Raycaster();
const ndc = new THREE.Vector2();
const pointers = new Map();
let dragDist = 0;

function floorHit(clientX, clientY) {
  const r = canvas.getBoundingClientRect();
  ndc.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
  // Skip see-through decals (contact shadows, light glows, cursor rings).
  const hit = raycaster.intersectObjects(scene.children, true)
    .find((h) => h.object.material.depthWrite !== false);
  if (!hit || !walkable.includes(hit.object) || hit.distance > 25) return null;
  return hit.point;
}

canvas.addEventListener('pointerdown', (e) => {
  if (e.pointerType === 'touch' && joyActive === e.pointerId) return;
  canvas.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  dragDist = 0;
  canvas.classList.add('dragging');
});
canvas.addEventListener('pointermove', (e) => {
  const p = pointers.get(e.pointerId);
  if (p) {
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    p.x = e.clientX; p.y = e.clientY;
    dragDist += Math.abs(dx) + Math.abs(dy);
    const s = (isTouch ? 0.0045 : 0.0032) * (camera.fov / 70);
    player.yaw += dx * s;
    player.pitch = Math.max(-1.2, Math.min(1.2, player.pitch + dy * s));
  } else if (!isTouch) {
    updateCursor(e.clientX, e.clientY);
  }
});
const endPointer = (e) => {
  if (!pointers.has(e.pointerId)) return;
  pointers.delete(e.pointerId);
  canvas.classList.remove('dragging');
  if (dragDist < 6 && e.type === 'pointerup') {
    const hit = floorHit(e.clientX, e.clientY);
    if (hit) walkTo(hit.x, hit.z);
  }
};
canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);
canvas.addEventListener('pointerleave', () => { cursor.visible = false; });
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  glide = null;
  const step = -Math.sign(e.deltaY) * 0.35;
  moveBy(-Math.sin(player.yaw) * step, -Math.cos(player.yaw) * step);
}, { passive: false });

function walkTo(x, z) {
  if (blocked(x, z)) {
    // Nudge the target out of furniture towards the player.
    const dx = player.x - x, dz = player.z - z, d = Math.hypot(dx, dz) || 1;
    for (let t = 0.1; t < d; t += 0.1) {
      if (!blocked(x + (dx / d) * t, z + (dz / d) * t)) { x += (dx / d) * t; z += (dz / d) * t; break; }
    }
  }
  glide = { x, z, stuck: 0 };
  showMarker(x, z);
}

// Floor cursor + destination marker
const ringGeo = new THREE.RingGeometry(0.16, 0.2, 40);
ringGeo.rotateX(-Math.PI / 2);
const cursor = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.75, depthWrite: false }));
cursor.renderOrder = 5;
cursor.visible = false;
scene.add(cursor);
const marker = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xffd28a, transparent: true, opacity: 0, depthWrite: false }));
marker.renderOrder = 5;
scene.add(marker);
let markerT = 0;
function showMarker(x, z) { marker.position.set(x, 0.01, z); markerT = 1; }
function updateCursor(cx, cy) {
  const hit = floorHit(cx, cy);
  cursor.visible = !!hit;
  if (hit) cursor.position.set(hit.x, 0.01, hit.z);
}

// Virtual joystick (touch devices)
let joyActive = null;
const joyEl = $('joystick'), knob = $('joy-knob');
if (isTouch) {
  joyEl.hidden = false;
  joyEl.addEventListener('pointerdown', (e) => {
    joyActive = e.pointerId;
    joyEl.setPointerCapture(e.pointerId);
    glide = null;
    joyMove(e);
  });
  joyEl.addEventListener('pointermove', (e) => { if (e.pointerId === joyActive) joyMove(e); });
  const joyEnd = (e) => {
    if (e.pointerId !== joyActive) return;
    joyActive = null; joy.x = joy.y = 0;
    knob.style.transform = '';
  };
  joyEl.addEventListener('pointerup', joyEnd);
  joyEl.addEventListener('pointercancel', joyEnd);
}
function joyMove(e) {
  const r = joyEl.getBoundingClientRect();
  const R = r.width / 2;
  let dx = e.clientX - (r.left + R), dy = e.clientY - (r.top + R);
  const d = Math.hypot(dx, dy);
  if (d > R) { dx *= R / d; dy *= R / d; }
  joy.x = dx / R; joy.y = dy / R;
  knob.style.transform = `translate(${dx}px, ${dy}px)`;
}

// ---------- viewpoints / UI ----------
let fade = 0, fadeTarget = null;
function goTo(vp, instant = false) {
  const apply = () => {
    player.x = vp.x; player.z = vp.z;
    player.yaw = yawTo(vp.look[0] - vp.x, vp.look[1] - vp.z);
    player.pitch = -0.08;
    glide = null;
  };
  if (instant) { apply(); return; }
  fadeTarget = apply;
}

const roomsEl = $('rooms');
for (const vp of VIEWPOINTS) {
  const b = document.createElement('button');
  b.className = 'chip';
  b.textContent = vp.name;
  b.dataset.id = vp.id;
  b.addEventListener('click', () => goTo(vp));
  roomsEl.appendChild(b);
}

$('title').textContent = CONFIG.title;
$('subtitle').textContent = CONFIG.subtitle;
$('intro-title').textContent = CONFIG.title;
$('intro-sub').textContent = CONFIG.subtitle;
$('disclaimer').textContent = CONFIG.disclaimer;
document.title = `${CONFIG.title} — 3D Tour`;
if (CONFIG.cta && CONFIG.cta.href) {
  const a = $('cta');
  a.textContent = CONFIG.cta.label;
  a.href = CONFIG.cta.href;
  a.hidden = false;
}

function toggleHelp(force) {
  const el = $('help');
  const show = force ?? el.hidden;
  el.hidden = !show;
}
$('help-btn').addEventListener('click', () => toggleHelp());
$('help-close').addEventListener('click', () => toggleHelp(false));
$('help').addEventListener('click', (e) => { if (e.target.id === 'help') toggleHelp(false); });
$('help-touch').hidden = !isTouch;
$('help-desktop').hidden = isTouch;
$('intro-touch').hidden = !isTouch;
$('intro-desktop').hidden = isTouch;

const fsBtn = $('fs-btn');
const root = document.documentElement;
if (!root.requestFullscreen && !root.webkitRequestFullscreen) fsBtn.hidden = true;
fsBtn.addEventListener('click', () => {
  if (document.fullscreenElement || document.webkitFullscreenElement) {
    (document.exitFullscreen || document.webkitExitFullscreen).call(document);
  } else {
    (root.requestFullscreen || root.webkitRequestFullscreen).call(root);
  }
});
$('map-toggle').addEventListener('click', () => $('minimap-wrap').classList.toggle('collapsed'));

// ---------- minimap ----------
const mm = $('minimap');
const mctx = mm.getContext('2d');
const [bx0, bz0, bx1, bz1] = PLAN.bounds;
let mmScale = 1;
function sizeMinimap() {
  const cssW = mm.clientWidth || 160;
  const cssH = cssW * ((bz1 - bz0) / (bx1 - bx0));
  mm.style.height = cssH + 'px';
  const dpr = Math.min(devicePixelRatio, 2);
  mm.width = cssW * dpr; mm.height = cssH * dpr;
  mmScale = (cssW * dpr) / (bx1 - bx0);
}
const toMap = (x, z) => [(x - bx0) * mmScale, (z - bz0) * mmScale];
function drawMinimap() {
  const w = mm.width, h = mm.height;
  mctx.clearRect(0, 0, w, h);
  mctx.fillStyle = 'rgba(255,255,255,0.9)';
  for (const [x0, z0, x1, z1] of PLAN.floors) {
    const [a, b] = toMap(x0, z0), [c, d] = toMap(x1, z1);
    mctx.fillRect(a, b, c - a, d - b);
  }
  mctx.fillStyle = 'rgba(40,40,40,0.18)';
  for (const [x0, z0, x1, z1] of colliders) {
    const [a, b] = toMap(x0, z0), [c, d] = toMap(x1, z1);
    mctx.fillRect(a, b, c - a, d - b);
  }
  // stairs hatching
  mctx.strokeStyle = 'rgba(0,0,0,0.25)';
  mctx.lineWidth = 1;
  for (let z = -1.4; z < 2.9; z += 0.27) {
    const [a, b] = toMap(3.6, z), [c] = toMap(4.7, z);
    mctx.beginPath(); mctx.moveTo(a, b); mctx.lineTo(c, b); mctx.stroke();
  }
  const [px, pz] = toMap(player.x, player.z);
  const r = 6 * (mm.width / mm.clientWidth || 1);
  // view cone
  mctx.fillStyle = 'rgba(214,140,60,0.28)';
  mctx.beginPath();
  mctx.moveTo(px, pz);
  const fovH = 0.8;
  const ang = -player.yaw - Math.PI / 2;
  mctx.arc(px, pz, r * 5, ang - fovH, ang + fovH);
  mctx.closePath(); mctx.fill();
  mctx.fillStyle = '#d0782c';
  mctx.strokeStyle = '#fff';
  mctx.lineWidth = r / 3;
  mctx.beginPath(); mctx.arc(px, pz, r, 0, Math.PI * 2); mctx.fill(); mctx.stroke();
}
mm.addEventListener('click', (e) => {
  const rect = mm.getBoundingClientRect();
  const sx = (e.clientX - rect.left) / rect.width, sz = (e.clientY - rect.top) / rect.height;
  const x = bx0 + sx * (bx1 - bx0), z = bz0 + sz * (bz1 - bz0);
  const inside = PLAN.floors.some(([x0, z0, x1, z1]) => x > x0 && x < x1 && z > z0 && z < z1);
  if (!inside || blocked(x, z)) return;
  fadeTarget = () => { player.x = x; player.z = z; glide = null; };
});

// ---------- resize ----------
function resize() {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (!w || !h) return;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.fov = (w / h < 0.8 ? 80 : isTouch ? 75 : 68);
  camera.updateProjectionMatrix();
  sizeMinimap();
}
new ResizeObserver(resize).observe(canvas);
resize();

// ---------- loop ----------
const clock = new THREE.Clock();
const fadeEl = $('fade');
const roomLabel = $('room-label');
let lastZone = null, bob = 0, started = false;

function tick() {
  const dt = Math.min(clock.getDelta(), 0.05);

  // input → movement
  let f = 0, s = 0, turn = 0;
  if (keys.has('w') || keys.has('arrowup')) f += 1;
  if (keys.has('s') || keys.has('arrowdown')) f -= 1;
  if (keys.has('d')) s += 1;
  if (keys.has('a')) s -= 1;
  if (keys.has('arrowleft') || keys.has('q')) turn += 1;
  if (keys.has('arrowright') || keys.has('e')) turn -= 1;
  f -= joy.y; s += joy.x;
  player.yaw += turn * 1.8 * dt;
  const speed = keys.has('shift') ? RUN : WALK;
  let moving = false;
  if (f || s) {
    const len = Math.max(1, Math.hypot(f, s));
    f /= len; s /= len;
    const sin = Math.sin(player.yaw), cos = Math.cos(player.yaw);
    const dx = (-sin * f + cos * s) * speed * dt, dz = (-cos * f - sin * s) * speed * dt;
    moving = moveBy(dx, dz) > 0.0005;
  } else if (glide) {
    const dx = glide.x - player.x, dz = glide.z - player.z, d = Math.hypot(dx, dz);
    if (d < 0.06) glide = null;
    else {
      const step = Math.min(d, 2.0 * dt * Math.min(1, d / 0.4 + 0.3));
      const got = moveBy((dx / d) * step, (dz / d) * step);
      moving = got > 0.0005;
      if (got < step * 0.3) { if (++glide.stuck > 10) glide = null; } else glide.stuck = 0;
    }
  }
  bob = moving ? bob + dt * 8 : bob * 0.9;

  camera.position.set(player.x, EYE + Math.sin(bob) * 0.012, player.z);
  camera.rotation.set(player.pitch, player.yaw, 0);

  // destination marker pulse
  if (markerT > 0) {
    markerT = Math.max(0, markerT - dt * 1.2);
    marker.material.opacity = markerT * 0.9;
    marker.scale.setScalar(1 + (1 - markerT) * 0.6);
  }

  // room-change fade
  if (fadeTarget) {
    fade = Math.min(1, fade + dt * 4);
    if (fade >= 1) { fadeTarget(); fadeTarget = null; }
  } else fade = Math.max(0, fade - dt * 3);
  fadeEl.style.opacity = fade;

  const zone = zoneAt(player.x, player.z);
  if (zone !== lastZone) {
    lastZone = zone;
    roomLabel.textContent = zone;
    roomLabel.classList.toggle('show', !!zone && started);
    for (const b of roomsEl.children) {
      const on = b.textContent === zone;
      b.classList.toggle('active', on);
      if (on && roomsEl.scrollWidth > roomsEl.clientWidth) {
        roomsEl.scrollTo({ left: b.offsetLeft - (roomsEl.clientWidth - b.offsetWidth) / 2, behavior: 'smooth' });
      }
    }
  }

  renderer.render(scene, camera);
  drawMinimap();
  requestAnimationFrame(tick);
}

// ---------- start ----------
goTo(VIEWPOINTS.find((v) => v.id === 'entry'), true);
const startBtn = $('start');
THREE.DefaultLoadingManager.onLoad = () => {
  startBtn.disabled = false;
  startBtn.textContent = 'Start the tour';
};
// Textures are tiny; don't keep people waiting if onLoad already fired.
setTimeout(() => { startBtn.disabled = false; startBtn.textContent = 'Start the tour'; }, 2500);
startBtn.addEventListener('click', () => {
  const intro = $('intro');
  intro.classList.add('hide');
  setTimeout(() => { intro.hidden = true; }, 500);
  document.body.classList.add('started');
  started = true;
  lastZone = null;
  canvas.focus();
});
requestAnimationFrame(tick);

// Allow a host page to deep-link a room: index.html#kitchen
const hashVp = VIEWPOINTS.find((v) => '#' + v.id === location.hash);
if (hashVp) goTo(hashVp, true);
window.__tour = { player, goTo, VIEWPOINTS, H };
