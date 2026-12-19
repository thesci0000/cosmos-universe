// Cosmos — 3D universe front-end (Three.js). Talks to server.py.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { CSS2DRenderer, CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { marked } from 'marked';
import { createStore, config } from './store.js';

let store; // set at start-up: PC server or Google Drive

const $ = (s) => document.querySelector(s);
const isMobile = matchMedia('(max-width: 760px)').matches || /iPhone|iPad|Android/i.test(navigator.userAgent);
const EDGE_COLORS = { link: '#ffd27a', similar: '#5ee7ff', tag: '#b48cff', day: '#ff7ab6' };
const KIND_ORDER = ['link', 'similar', 'tag', 'day'];
const TYPE_ICON = { note: '📝', idea: '💡', photo: '📷', video: '🎬', journal: '📔' };
const KIND_ID = { rocky: 0, gas: 1, ringed: 2, lava: 3, ice: 4 };
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const encPath = (p) => p.split('/').map(encodeURIComponent).join('/');
const hash = (s) => { let h = 2166136261; for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return ((h >>> 0) % 100000) / 100000; };

// ------------------------------------------------------------------ renderer & scene
const canvas = $('#scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: !isMobile, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, isMobile ? 1.5 : 2));
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, 0.1, 6000);
camera.position.set(0, 520, 1500); // the intro flies in from deep space

const labelRenderer = new CSS2DRenderer({ element: $('#labels') });
labelRenderer.setSize(innerWidth, innerHeight);

const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.dampingFactor = 0.06;
controls.minDistance = 3;
controls.maxDistance = 1100;
controls.autoRotate = true;
controls.autoRotateSpeed = 0.18;

const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), isMobile ? 0.7 : 0.8, 0.5, 0.42);
composer.addPass(bloom);
composer.addPass(new OutputPass());

scene.add(new THREE.AmbientLight(0x334466, 0.7));
const sunLight = new THREE.PointLight(0xffd9a8, 4, 0, 0);
scene.add(sunLight);

const NOISE = /* glsl */`
float hash3(vec3 p){ p = fract(p*0.3183099 + .1); p *= 17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float noise(vec3 x){ vec3 i = floor(x); vec3 f = fract(x); f = f*f*(3.0-2.0*f);
  return mix(mix(mix(hash3(i+vec3(0,0,0)),hash3(i+vec3(1,0,0)),f.x), mix(hash3(i+vec3(0,1,0)),hash3(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(hash3(i+vec3(0,0,1)),hash3(i+vec3(1,0,1)),f.x), mix(hash3(i+vec3(0,1,1)),hash3(i+vec3(1,1,1)),f.x),f.y), f.z); }
float fbm(vec3 p){ float v = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { v += a*noise(p); p = p*2.03 + vec3(1.7); a *= 0.5; } return v; }
`;

function glowTexture(inner = 'rgba(255,240,210,1)', outer = 'rgba(255,140,40,0)') {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d'); const grd = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  grd.addColorStop(0, inner); grd.addColorStop(0.25, inner.replace(/[\d.]+\)$/, '0.5)')); grd.addColorStop(1, outer);
  g.fillStyle = grd; g.fillRect(0, 0, 256, 256);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
const softGlow = glowTexture('rgba(255,255,255,1)', 'rgba(255,255,255,0)');

// ------------------------------------------------------------------ background: stars & nebula
const sky = {};
(function makeSky() {
  const n = isMobile ? 5000 : 11000;
  const pos = new Float32Array(n * 3), col = new Float32Array(n * 3), size = new Float32Array(n);
  const c = new THREE.Color();
  for (let i = 0; i < n; i++) {
    const r = 1000 + Math.random() * 2200;
    const u = Math.random() * 2 - 1, th = Math.random() * Math.PI * 2;
    let y = u; if (i % 3 === 0) y *= 0.15; // a faint galactic band
    const s = Math.sqrt(1 - y * y);
    pos.set([r * s * Math.cos(th), r * y, r * s * Math.sin(th)], i * 3);
    c.setHSL(Math.random() < 0.7 ? 0.6 : 0.08, 0.6, 0.75 + Math.random() * 0.25);
    col.set([c.r, c.g, c.b], i * 3);
    size[i] = Math.random() < 0.02 ? 9 : 1.5 + Math.random() * 3.5;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('size', new THREE.BufferAttribute(size, 1));
  const mat = new THREE.ShaderMaterial({
    uniforms: { t: { value: 0 }, pr: { value: renderer.getPixelRatio() } },
    vertexShader: `attribute float size; attribute vec3 color; varying vec3 vC; varying float vTw; uniform float t; uniform float pr;
      void main(){ vC = color; vTw = 0.6 + 0.4*sin(t*1.5 + position.x*0.37 + position.z*0.11);
        vec4 mv = modelViewMatrix*vec4(position,1.); gl_Position = projectionMatrix*mv; gl_PointSize = size*pr*(900.0/ -mv.z); }`,
    fragmentShader: `varying vec3 vC; varying float vTw; void main(){ float d = length(gl_PointCoord-0.5); float a = smoothstep(0.5,0.0,d); gl_FragColor = vec4(vC*vTw, a*a); }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const stars = new THREE.Points(geo, mat); stars.userData.mat = mat; stars.renderOrder = -1; scene.add(stars);
  sky.stars = stars;

  const neb = new THREE.Mesh(new THREE.SphereGeometry(3800, 48, 32), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, transparent: false,
    vertexShader: `varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: NOISE + `varying vec3 vD; void main(){
      float n = fbm(vD*3.0); float m = fbm(vD*6.0 + 4.0);
      float band = exp(-pow(vD.y*3.2, 2.0));
      vec3 c = mix(vec3(0.05,0.02,0.12), vec3(0.25,0.08,0.35), n) + vec3(0.02,0.18,0.25)*pow(m,3.0)*2.0;
      gl_FragColor = vec4(c*(0.12 + band*0.4)*smoothstep(0.4,0.85,n+band*0.2), 1.0); }`,
  }));
  neb.renderOrder = -2; // opaque pass: drawn first, never paints over lines/rings
  scene.add(neb);
})();

// ------------------------------------------------------------------ the Dyson sphere
const core = new THREE.Group(); scene.add(core);
const starMat = new THREE.ShaderMaterial({
  uniforms: { t: { value: 0 } },
  vertexShader: `varying vec3 vP; varying vec3 vN; void main(){ vP = position; vN = normalize(normalMatrix*normal); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
  fragmentShader: NOISE + `uniform float t; varying vec3 vP; varying vec3 vN; void main(){
    float n = fbm(vP*0.7 + vec3(t*0.12)); float n2 = fbm(vP*2.1 - vec3(t*0.25));
    vec3 c = mix(vec3(1.0,0.38,0.05), vec3(1.0,0.88,0.55), n*1.25);
    c += vec3(1.0,0.75,0.35)*pow(n2,3.0)*2.2;
    float rim = pow(1.0 - abs(vN.z), 2.0); c += vec3(1.0,0.45,0.1)*rim*1.2;
    gl_FragColor = vec4(c*1.15, 1.0); }`,
});
const star = new THREE.Mesh(new THREE.SphereGeometry(6, 64, 48), starMat);
core.add(star);
const glow1 = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
glow1.scale.setScalar(26); glow1.material.opacity = 0.75; core.add(glow1);
const glow2 = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture('rgba(255,170,90,0.12)', 'rgba(120,60,255,0)'), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
glow2.scale.setScalar(120); core.add(glow2);

// lattice frame
const shell = new THREE.Group(); core.add(shell);
const lattice = new THREE.LineSegments(
  new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(10.5, 2), 0.1),
  new THREE.LineBasicMaterial({ color: 0x8fc8ff, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false }));
shell.add(lattice);
// partially built solar-collector panels
(function panels() {
  const src = new THREE.IcosahedronGeometry(10.6, 2).toNonIndexed().attributes.position;
  const out = [];
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), m = new THREE.Vector3();
  for (let i = 0; i < src.count; i += 3) {
    if (hash('panel' + i) > 0.58) continue;
    a.fromBufferAttribute(src, i); b.fromBufferAttribute(src, i + 1); c.fromBufferAttribute(src, i + 2);
    m.copy(a).add(b).add(c).divideScalar(3);
    for (const v of [a, b, c]) { v.lerp(m, 0.14); out.push(v.x, v.y, v.z); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(out, 3)); g.computeVertexNormals();
  const mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0x1b2a4a, metalness: 0.85, roughness: 0.3, emissive: 0x0b1d3d, side: THREE.DoubleSide }));
  shell.add(mesh);
})();
// swarm rings with collector satellites
const rings = [];
[[15, 0.35, 0.1, '#7cc7ff'], [18.5, -0.5, 0.8, '#ffb86b'], [22, 1.1, -0.3, '#b48cff']].forEach(([r, rx, rz, col], i) => {
  const g = new THREE.Group(); g.rotation.set(rx, 0, rz);
  const torus = new THREE.Mesh(new THREE.TorusGeometry(r, 0.06, 6, 200), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.8 }));
  torus.rotation.x = Math.PI / 2; g.add(torus);
  const n = 36 + i * 10;
  const inst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.9, 0.08, 0.5), new THREE.MeshStandardMaterial({ color: 0xc8d6ff, metalness: 0.9, roughness: 0.25, emissive: new THREE.Color(col).multiplyScalar(0.35) }), n);
  const d = new THREE.Object3D();
  for (let k = 0; k < n; k++) { const a = (k / n) * Math.PI * 2; d.position.set(Math.cos(a) * r, 0, Math.sin(a) * r); d.rotation.set(0, -a, 0.4); d.updateMatrix(); inst.setMatrixAt(k, d.matrix); }
  g.add(inst); core.add(g); rings.push({ g, speed: 0.05 + i * 0.03 });
});
const coreLabel = makeLabel('Dyson Sphere', 'Mission Control', () => focusCore(true));
coreLabel.position.set(0, 26, 0); core.add(coreLabel);

// ------------------------------------------------------------------ planets
const planetVert = `varying vec3 vP; varying vec3 vWN; varying vec3 vWP; void main(){ vP = position; vWN = normalize(mat3(modelMatrix)*normal); vec4 w = modelMatrix*vec4(position,1.); vWP = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }`;
const planetFrag = NOISE + `uniform vec3 color; uniform float kind; uniform float t; uniform vec3 seed; varying vec3 vP; varying vec3 vWN; varying vec3 vWP;
void main(){
  vec3 p = normalize(vP)*2.0 + seed; vec3 base; vec3 emis = vec3(0.0); float lat = normalize(vP).y;
  if (kind < 0.5) { float h = fbm(p*1.6); vec3 land = mix(vec3(0.22,0.42,0.2), vec3(0.62,0.55,0.4), fbm(p*4.0));
    base = h > 0.53 ? land : color*(0.35 + h*0.6);
    float cl = smoothstep(0.56, 0.78, fbm(p*2.6 + vec3(t*0.03,0.,0.))); base = mix(base, vec3(1.0), cl*0.7);
  } else if (kind < 1.5) { float b = sin(lat*16.0 + fbm(p*2.0 + vec3(t*0.04,0.,0.))*5.0);
    base = mix(color*0.55, color*1.25 + 0.08, b*0.5 + 0.5);
    float spot = smoothstep(0.12, 0.0, length(vec2(atan(vP.z,vP.x)-1.0, lat+0.3)*vec2(0.6,2.4)));
    base = mix(base, vec3(0.9,0.4,0.25), spot);
  } else if (kind < 2.5) { float b = sin(lat*24.0 + fbm(p*1.5)*3.0);
    base = mix(color*0.85, vec3(1.0,0.95,0.85), b*0.3 + 0.35);
  } else if (kind < 3.5) { float n = fbm(p*2.6 + vec3(t*0.01)); float cr = smoothstep(0.47,0.5,n) - smoothstep(0.5,0.54,n);
    base = vec3(0.07,0.04,0.04) + vec3(0.22,0.1,0.08)*n; emis = color*cr*3.5 + color*0.15*pow(n,4.0);
  } else { float n = fbm(p*3.2); base = mix(vec3(0.82,0.93,1.0), color, n*0.7);
    float cr = smoothstep(0.02,0.0,abs(fbm(p*5.0)-0.5)); base = mix(base, color*0.5, cr);
  }
  vec3 N = normalize(vWN); vec3 L = normalize(-vWP); vec3 V = normalize(cameraPosition - vWP);
  float diff = max(dot(N,L), 0.0); float rim = pow(1.0 - max(dot(V,N),0.0), 3.0);
  float spec = kind > 3.5 || kind < 0.5 ? pow(max(dot(reflect(-L,N),V),0.0), 30.0)*0.6 : 0.0;
  vec3 col = base*(0.06 + diff*1.15) + spec + color*rim*(0.25 + diff*0.8) + emis;
  gl_FragColor = vec4(col, 1.0);
}`;
const atmoMat = (color) => new THREE.ShaderMaterial({
  uniforms: { color: { value: new THREE.Color(color) } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.BackSide,
  vertexShader: `varying vec3 vN; varying vec3 vWP; void main(){ vN = normalize(mat3(modelMatrix)*normal); vec4 w = modelMatrix*vec4(position,1.); vWP = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }`,
  fragmentShader: `uniform vec3 color; varying vec3 vN; varying vec3 vWP; void main(){ vec3 V = normalize(cameraPosition - vWP); float f = pow(1.0 - abs(dot(V, vN)), 1.6); float lit = 0.35 + 0.65*max(dot(vN, normalize(-vWP)),0.0); gl_FragColor = vec4(color, 1.0)*f*0.55*lit; }`,
});
const ringMat = (color) => new THREE.ShaderMaterial({
  uniforms: { color: { value: new THREE.Color(color) }, r0: { value: 0 }, r1: { value: 0 } }, transparent: true, depthWrite: false, side: THREE.DoubleSide,
  vertexShader: `varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
  fragmentShader: NOISE + `uniform vec3 color; uniform float r0; uniform float r1; varying vec3 vP; void main(){ float r = (length(vP.xy) - r0)/(r1 - r0);
    float bands = 0.45 + 0.55*noise(vec3(r*38.0, 0.0, 0.0)); float a = smoothstep(0.0,0.08,r)*smoothstep(1.0,0.85,r)*bands*(r > 0.42 && r < 0.47 ? 0.15 : 1.0);
    gl_FragColor = vec4(mix(color, vec3(1.0,0.96,0.9), 0.3)*0.7, a*0.6); }`,
});

const planets = new Map(); // section name -> planet record
let sections = [];

function makeLabel(title, sub, onClick) {
  const el = document.createElement('div'); el.className = 'planet-label';
  el.innerHTML = `${esc(title)}<span>${esc(sub)}</span>`;
  el.addEventListener('pointerdown', (e) => e.stopPropagation());
  el.addEventListener('click', (e) => { e.stopPropagation(); onClick(); });
  const o = new CSS2DObject(el); o.userData.el = el; return o;
}

function buildPlanets() {
  for (const p of planets.values()) { scene.remove(p.group); scene.remove(p.path); p.label.element.remove(); }
  planets.clear();
  const worlds = sections.filter((s) => s.role !== 'core');
  worlds.forEach((s, i) => {
    const count = items.filter((it) => it.section === s.name).length;
    const R = 62 + i * 30;
    const size = 3.2 + Math.min(3.2, Math.sqrt(count) * 0.45);
    const group = new THREE.Group();
    const tilt = new THREE.Euler((hash(s.name) - 0.5) * 0.12, 0, (hash(s.name + 'z') - 0.5) * 0.12);
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(size, 64, 48), new THREE.ShaderMaterial({
      uniforms: { color: { value: new THREE.Color(s.color) }, kind: { value: KIND_ID[s.kind] ?? 0 }, t: { value: 0 }, seed: { value: new THREE.Vector3(hash(s.name) * 40, hash(s.name + 1) * 40, 0) } },
      vertexShader: planetVert, fragmentShader: planetFrag,
    }));
    mesh.rotation.z = 0.35; mesh.userData.section = s; group.add(mesh);
    const atmo = new THREE.Mesh(new THREE.SphereGeometry(size * 1.18, 48, 32), atmoMat(s.color)); group.add(atmo);
    if (s.kind === 'ringed') {
      const r0 = size * 1.45, r1 = size * 2.5;
      const ring = new THREE.Mesh(new THREE.RingGeometry(r0, r1, 160, 1), ringMat(s.color));
      ring.material.uniforms.r0.value = r0; ring.material.uniforms.r1.value = r1;
      ring.rotation.set(-Math.PI / 2 + 0.45, 0.2, 0); group.add(ring);
    }
    const label = makeLabel(s.body, `${s.name} · ${count}`, () => openPlanet(s));
    label.position.set(0, size + 2.5, 0); group.add(label);
    // orbit path
    const pts = []; for (let k = 0; k <= 256; k++) { const a = (k / 256) * Math.PI * 2; pts.push(new THREE.Vector3(Math.cos(a) * R, 0, Math.sin(a) * R).applyEuler(tilt)); }
    const path = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: s.color, transparent: true, opacity: 0.16, depthWrite: false }));
    scene.add(path); scene.add(group);
    planets.set(s.name, { s, group, mesh, R, size, tilt, phase: i * 2.39 + hash(s.name) * 2, w: 5 / Math.pow(R, 1.5), label, path, count });
  });
}

// ------------------------------------------------------------------ items (moons, satellites, photos…)
let items = [], edges = [], itemsById = new Map(), byName = new Map(), graphVersion = null, vaultName = 'Cosmos';
const itemObjs = new Map(); // id -> {it, obj, pick, pos, ...}
const pickables = [];
const thumbCache = new Map();
const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: ringTexture(), color: 0x7cc7ff, opacity: 0.45, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
halo.visible = false; scene.add(halo);

function ringTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  g.strokeStyle = 'rgba(255,255,255,0.95)'; g.lineWidth = 5; g.shadowColor = '#7cc7ff'; g.shadowBlur = 12;
  g.beginPath(); g.arc(64, 64, 52, 0, Math.PI * 2); g.stroke();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

function placeholderCanvas(icon, color) {
  const c = document.createElement('canvas'); c.width = c.height = 192; const g = c.getContext('2d');
  roundRect(g, 4, 4, 184, 184, 26); g.fillStyle = '#0c1226'; g.fill(); g.lineWidth = 6; g.strokeStyle = color; g.stroke();
  g.font = '80px system-ui'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(icon, 96, 100); return c;
}
function roundRect(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }

const thumbQueue = []; let thumbBusy = false;
function thumbTexture(it, color) {
  if (thumbCache.has(it.media)) return thumbCache.get(it.media);
  const c = placeholderCanvas(it.type === 'video' ? '🎬' : '📷', color);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  thumbCache.set(it.media, tex); thumbQueue.push({ it, tex, c, color }); pumpThumbs(); return tex;
}
async function pumpThumbs() {
  if (thumbBusy) return; thumbBusy = true;
  while (thumbQueue.length) {
    const { it, tex, c, color } = thumbQueue.shift();
    try {
      const src = await store.mediaUrl(it, 'thumb');
      let el, w, h;
      if (it.type === 'video' && store.mode === 'server') {
        el = document.createElement('video'); el.muted = true; el.playsInline = true; el.preload = 'auto'; el.src = src;
        await timeout(new Promise((ok, bad) => { el.onloadeddata = ok; el.onerror = bad; }), 8000);
        el.currentTime = Math.min(1, (el.duration || 2) / 3);
        await timeout(new Promise((ok) => { el.onseeked = ok; }), 4000);
        w = el.videoWidth; h = el.videoHeight;
      } else {
        el = new Image(); el.decoding = 'async'; el.src = src; await el.decode(); w = el.naturalWidth; h = el.naturalHeight;
      }
      const g = c.getContext('2d'); g.clearRect(0, 0, 192, 192);
      g.save(); roundRect(g, 4, 4, 184, 184, 26); g.clip();
      const s = Math.max(184 / w, 184 / h); g.drawImage(el, 96 - (w * s) / 2, 96 - (h * s) / 2, w * s, h * s); g.restore();
      roundRect(g, 4, 4, 184, 184, 26); g.lineWidth = 5; g.strokeStyle = color; g.stroke();
      if (it.type === 'video') { g.fillStyle = 'rgba(0,0,0,.45)'; g.beginPath(); g.arc(96, 96, 30, 0, 7); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.moveTo(86, 78); g.lineTo(116, 96); g.lineTo(86, 114); g.fill(); if (el.tagName === 'VIDEO') { el.removeAttribute('src'); el.load(); } }
      tex.needsUpdate = true;
    } catch (e) { /* keep the placeholder (e.g. HEIC on a PC browser) */ }
  }
  thumbBusy = false;
}
const timeout = (p, ms) => Promise.race([p, new Promise((_, bad) => setTimeout(() => bad(new Error('timeout')), ms))]);

const geoNote = new THREE.SphereGeometry(0.55, 20, 14);
const geoIdea = new THREE.IcosahedronGeometry(0.65, 0);
const geoJournal = new THREE.OctahedronGeometry(0.6, 0);

function buildItems() {
  for (const o of itemObjs.values()) { scene.remove(o.obj); }
  itemObjs.clear(); pickables.length = 0;
  const perSection = new Map();
  for (const it of items) {
    const key = it.core || !planets.has(it.section) ? '@core' : it.section;
    if (!perSection.has(key)) perSection.set(key, []);
    perSection.get(key).push(it);
  }
  for (const [key, list] of perSection) {
    list.sort((a, b) => a.created.localeCompare(b.created));
    const planet = planets.get(key);
    const color = new THREE.Color(planet ? planet.s.color : '#ffcf8a');
    list.forEach((it, k) => {
      const per = 12, layer = Math.floor(k / per), slot = k % per;
      const r = planet ? planet.size * 2.1 + 3 + layer * 2.6 : 30 + layer * 3.2;
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler((hash(it.id) - 0.5) * 1.1, hash(it.id + 'n') * Math.PI * 2, (hash(it.id + 'z') - 0.5) * 0.6));
      let obj;
      const c = color.clone().lerp(new THREE.Color('#ffffff'), 0.35);
      if (it.type === 'photo' || it.type === 'video') {
        obj = new THREE.Sprite(new THREE.SpriteMaterial({ map: thumbTexture(it, '#' + color.getHexString()), color: 0xd8d8d8 }));
        obj.scale.setScalar(2.6);
      } else if (it.type === 'idea') {
        obj = new THREE.Mesh(geoIdea, new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffe08a') }));
        const g = new THREE.Sprite(new THREE.SpriteMaterial({ map: softGlow, color: 0xffc860, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.8 }));
        g.scale.setScalar(4); obj.add(g);
      } else if (it.type === 'journal') {
        obj = new THREE.Mesh(geoJournal, new THREE.MeshBasicMaterial({ color: c }));
      } else {
        obj = new THREE.Mesh(geoNote, new THREE.MeshBasicMaterial({ color: c }));
      }
      obj.userData.item = it;
      scene.add(obj); pickables.push(obj);
      itemObjs.set(it.id, { it, obj, planet, r, q, phase: (slot / per) * Math.PI * 2 + layer * 0.45 + hash(it.id) * 0.25, w: (planet ? 0.5 : 0.25) / Math.sqrt(r), pos: new THREE.Vector3(), base: obj.scale.x });
    });
  }
  buildEdges();
}

// ------------------------------------------------------------------ connections
const SEG = 12;
let edgeLines = null, edgeRecs = [];
const enabledKinds = new Set(KIND_ORDER);
function buildEdges() {
  if (edgeLines) { scene.remove(edgeLines); edgeLines.geometry.dispose(); }
  edgeRecs = edges.map((e) => ({ e, a: itemObjs.get(e.s), b: itemObjs.get(e.t) })).filter((r) => r.a && r.b);
  const n = edgeRecs.length * SEG * 2;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  edgeLines = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }));
  edgeLines.frustumCulled = false;
  scene.add(edgeLines); colorEdges();
}
function colorEdges() {
  if (!edgeLines) return;
  const col = edgeLines.geometry.attributes.color.array; const c = new THREE.Color();
  edgeRecs.forEach((r, i) => {
    const kind = KIND_ORDER.find((k) => r.e.kinds.includes(k) && enabledKinds.has(k));
    let k = 0;
    if (kind) {
      c.set(EDGE_COLORS[kind]);
      if (selectedId) k = r.e.s === selectedId || r.e.t === selectedId ? 1.0 : 0.05;
      else if (matchSet) k = matchSet.has(r.e.s) && matchSet.has(r.e.t) ? 0.7 : 0.04;
      else k = kind === 'link' ? 0.55 : kind === 'similar' ? 0.22 + r.e.w * 0.4 : 0.25;
    }
    for (let s = 0; s < SEG * 2; s++) {
      const fade = 0.55 + 0.45 * Math.sin((Math.floor((s + 1) / 2) / SEG) * Math.PI); // brighter mid-arc
      col.set([c.r * k * fade, c.g * k * fade, c.b * k * fade], (i * SEG * 2 + s) * 3);
    }
  });
  edgeLines.geometry.attributes.color.needsUpdate = true;
}
const _m = new THREE.Vector3(), _p = new THREE.Vector3(), _q = new THREE.Vector3();
function updateEdges() {
  if (!edgeLines) return;
  const pos = edgeLines.geometry.attributes.position.array;
  edgeRecs.forEach((r, i) => {
    const A = r.a.pos, B = r.b.pos;
    _m.copy(A).add(B).multiplyScalar(0.5);
    const d = A.distanceTo(B);
    _m.addScaledVector(_q.copy(_m).normalize(), d * 0.12).y += d * 0.12; // arc outward & upward
    let o = i * SEG * 6;
    for (let s = 0; s < SEG; s++) {
      for (const tt of [s / SEG, (s + 1) / SEG]) {
        const u = 1 - tt;
        _p.set(u * u * A.x + 2 * u * tt * _m.x + tt * tt * B.x, u * u * A.y + 2 * u * tt * _m.y + tt * tt * B.y, u * u * A.z + 2 * u * tt * _m.z + tt * tt * B.z);
        pos[o++] = _p.x; pos[o++] = _p.y; pos[o++] = _p.z;
      }
    }
  });
  edgeLines.geometry.attributes.position.needsUpdate = true;
}

const PULSES = 90;
const pulseGeo = new THREE.BufferGeometry();
pulseGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(PULSES * 3), 3));
pulseGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(PULSES * 3), 3));
const pulses = new THREE.Points(pulseGeo, new THREE.PointsMaterial({ size: 0.9, map: softGlow, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
pulses.frustumCulled = false; scene.add(pulses);
const _c = new THREE.Color();
function updatePulses(t) {
  const pos = pulseGeo.attributes.position.array, col = pulseGeo.attributes.color.array; let n = 0;
  if (selectedId) {
    edgeRecs.forEach((r, i) => {
      if (n >= PULSES || (r.e.s !== selectedId && r.e.t !== selectedId)) return;
      const kind = KIND_ORDER.find((k) => r.e.kinds.includes(k) && enabledKinds.has(k)); if (!kind) return;
      const out = r.e.s === selectedId; const A = (out ? r.a : r.b).pos, B = (out ? r.b : r.a).pos;
      _m.copy(A).add(B).multiplyScalar(0.5); const d = A.distanceTo(B); _m.addScaledVector(_q.copy(_m).normalize(), d * 0.12).y += d * 0.12;
      _c.set(EDGE_COLORS[kind]);
      for (let k = 0; k < 3 && n < PULSES; k++, n++) {
        const tt = (t * 0.32 + k / 3 + i * 0.137) % 1, u = 1 - tt;
        pos.set([u * u * A.x + 2 * u * tt * _m.x + tt * tt * B.x, u * u * A.y + 2 * u * tt * _m.y + tt * tt * B.y, u * u * A.z + 2 * u * tt * _m.z + tt * tt * B.z], n * 3);
        col.set([_c.r, _c.g, _c.b], n * 3);
      }
    });
  }
  pulseGeo.setDrawRange(0, n); pulseGeo.attributes.position.needsUpdate = true; pulseGeo.attributes.color.needsUpdate = true;
}
const selLabelEl = document.createElement('div'); selLabelEl.className = 'sel-label';
const selLabel = new CSS2DObject(selLabelEl); selLabel.visible = false; scene.add(selLabel);

// ------------------------------------------------------------------ data

async function loadGraph() {
  const g = await store.graph(graphVersion);
  if (g.same) return;
  const secSig = (x) => JSON.stringify(x.map((s) => [s.name, s.body, s.kind, s.color, s.role]));
  const sectionsChanged = secSig(g.sections) !== secSig(sections);
  const countsChanged = !sectionsChanged && g.sections.some((s) => g.items.filter((i) => i.section === s.name).length !== (planets.get(s.name)?.count ?? -1));
  graphVersion = g.version; vaultName = g.vault || vaultName;
  sections = g.sections; items = g.items; edges = g.edges;
  itemsById = new Map(items.map((i) => [i.id, i]));
  byName = new Map();
  for (const it of items) {
    byName.set(it.title.toLowerCase(), it); byName.set(it.id.slice(0, -3).toLowerCase(), it);
    if (it.media) { byName.set(it.media.split('/').pop().toLowerCase(), it); }
  }
  if (sectionsChanged || countsChanged) buildPlanets();
  buildItems(); renderSystems();
  $('#stats').textContent = `${items.length} objects · ${edges.length} connections · ${planets.size} worlds`;
  if (selectedId && !itemsById.has(selectedId)) closePanel();
  if (matchSet) runSearch();
}

// ------------------------------------------------------------------ systems nav
function renderSystems() {
  const nav = $('#systems');
  const coreCount = items.filter((i) => i.core || !planets.has(i.section)).length;
  const rows = [`<button data-core><span class="dot" style="--c:#ffb86b"></span><div>Dyson Sphere<span class="sub">Mission Control</span></div><span class="count">${coreCount}</span></button>`];
  for (const p of planets.values()) rows.push(`<button data-sec="${esc(p.s.name)}"><span class="dot" style="--c:${esc(p.s.color)}"></span><div>${esc(p.s.body)}<span class="sub">${esc(p.s.name)}</span></div><span class="count">${p.count}</span></button>`);
  nav.innerHTML = rows.join('');
  nav.querySelectorAll('button').forEach((b) => b.onclick = () => b.dataset.core !== undefined ? focusCore(true) : openPlanet(planets.get(b.dataset.sec).s));
}

// ------------------------------------------------------------------ camera focus
let focus = null;
function focusOn(getPos, dist) { focus = { getPos, dist }; controls.autoRotate = false; }
function focusCore(panel) {
  focusOn(() => core.position, isMobile ? 120 : 85);
  if (panel) openCorePanel();
}
function goHome() { focus = { getPos: () => core.position, dist: isMobile ? 400 : 310, release: true }; controls.autoRotate = true; closePanel(); }

// ------------------------------------------------------------------ panel
let selectedId = null;
function closePanel() { $('#panel').classList.add('hidden'); selectedId = null; halo.visible = false; colorEdges(); }
function showPanel(html) { const p = $('#panel'); $('#panelBody').innerHTML = html; p.classList.remove('hidden'); p.scrollTop = 0; wireLinks($('#panelBody')); hydrateMedia($('#panelBody')); }
function mediaSlot(it) { return `<div class="media-slot" data-media="${esc(it.id)}">${it.type === 'video' ? '🎬' : '📷'}</div>`; }
function hydrateMedia(root) {
  root.querySelectorAll('[data-media]').forEach(async (el) => {
    const it = itemsById.get(el.dataset.media); if (!it) return;
    try {
      if (it.type === 'video') {
        const v = document.createElement('video'); v.controls = true; v.playsInline = true; v.preload = 'metadata';
        if (store.mode === 'drive') {
          el.innerHTML = '<button class="btn">▶ Load video</button>';
          el.querySelector('button').onclick = async () => { el.textContent = 'Downloading video…'; v.src = await store.mediaUrl(it, 'full'); el.replaceWith(v); v.play().catch(() => {}); };
          return;
        }
        v.src = await store.mediaUrl(it, 'full'); el.replaceWith(v);
      } else {
        const img = new Image(); img.src = await store.mediaUrl(it, 'full'); img.onload = () => el.replaceWith(img);
      }
    } catch (e) { el.textContent = 'Could not load this file.'; }
  });
}
$('#panelClose').onclick = closePanel;
addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { closePanel(); closeModal(); return; }
  if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName) || !modal.classList.contains('hidden') || e.ctrlKey || e.metaKey) return;
  if (e.key === '/') { e.preventDefault(); searchEl.focus(); }
  if (e.key === 'n') { e.preventDefault(); openEditor({ type: 'note' }); }
  if (e.key === 'i') { e.preventDefault(); openEditor({ type: 'idea' }); }
  if (e.key === 'c') goHome();
});

function sectionOf(it) { return planets.get(it.section)?.s; }
function colorOf(it) { return sectionOf(it)?.color || '#ffb86b'; }

function mdToHtml(text, it) {
  text = text.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, '').replace(/%%[\s\S]*?%%/g, '');
  text = text.replace(/!\[\[([^\]|#]+)(?:\|[^\]]*)?\]\]/g, (m, target) => {
    const ref = byName.get(target.trim().toLowerCase()) || byName.get(target.trim().split('/').pop().toLowerCase());
    if (ref && ref.media) {
      if (it && ref.id === it.id) return ''; // shown above already
      return mediaSlot(ref);
    }
    return ref ? `<a class="wl" data-target="${esc(ref.id)}">${esc(ref.title)}</a>` : '';
  });
  text = text.replace(/\[\[([^\]|#^]+)(?:[#^][^\]|]*)?(?:\|([^\]]+))?\]\]/g, (m, target, alias) => `<a class="wl" data-target="${esc(target.trim())}">${esc(alias || target.split('/').pop())}</a>`);
  text = text.replace(/(^|\s)#([A-Za-z][\w/-]*)/g, (m, pre, tag) => `${pre}<a class="tag-inline" data-tag="${esc(tag)}">#${esc(tag)}</a>`);
  return marked.parse(text);
}
function resolveTarget(t) {
  const k = t.toLowerCase().replace(/\.md$/, '');
  return itemsById.get(t) || byName.get(k) || byName.get(k.split('/').pop());
}
function wireLinks(root) {
  root.querySelectorAll('[data-target]').forEach((a) => a.onclick = () => {
    const t = a.dataset.target; const it = resolveTarget(t);
    if (it) return openItem(it);
    const sec = sections.find((s) => s.name.toLowerCase() === t.split('/')[0].toLowerCase());
    if (sec) return sec.role === 'core' ? focusCore(true) : openPlanet(sec);
    toast('That note does not exist yet');
  });
  root.querySelectorAll('[data-tag]').forEach((a) => a.onclick = () => { $('#search').value = '#' + a.dataset.tag; runSearch(); });
  root.querySelectorAll('[data-act]').forEach((b) => b.onclick = () => panelAction(b.dataset.act, b.dataset));
}

function connectionsOf(id) {
  return edges.filter((e) => e.s === id || e.t === id).map((e) => ({ other: itemsById.get(e.s === id ? e.t : e.s), kinds: e.kinds, w: e.w }))
    .filter((c) => c.other).sort((a, b) => KIND_ORDER.indexOf(a.kinds[0]) - KIND_ORDER.indexOf(b.kinds[0]) || b.w - a.w);
}

async function openItem(it) {
  selectedId = it.id; colorEdges();
  const o = itemObjs.get(it.id);
  if (o) { focusOn(() => o.pos, it.type === 'photo' || it.type === 'video' ? 18 : 16); halo.visible = true; }
  const sec = sectionOf(it);
  const head = `<div class="kicker"><i style="--c:${esc(colorOf(it))}"></i>${esc(sec ? sec.body : 'Dyson Sphere')} · ${TYPE_ICON[it.type] || '•'} ${esc(it.type)}</div>
    <h2>${esc(it.title)}</h2><div class="tags">${it.tags.map((t) => `<span class="tag" data-tag="${esc(t)}">#${esc(t)}</span>`).join('')}</div>`;
  showPanel(head + '<div class="md">…</div>');
  let content = '';
  try { content = (await store.note(it.id)).content; } catch (e) { content = '*Could not load this note.*'; }
  if (selectedId !== it.id) return;
  const media = it.media ? `<div class="media">${mediaSlot(it)}</div>` : '';
  const conns = connectionsOf(it.id);
  const connHtml = conns.length ? conns.map((c) => `<button class="conn" data-target="${esc(c.other.id)}">${TYPE_ICON[c.other.type] || '•'} ${esc(c.other.title)}
      <span class="k">${c.kinds.map((k) => `<i title="${k}" style="--c:${EDGE_COLORS[k]}"></i>`).join('')}</span></button>`).join('')
    : '<p class="hint" style="color:var(--muted);font-size:13px">No connections yet. Add [[links]], #tags or a few descriptive words and Cosmos will find its neighbours.</p>';
  const obsidianUrl = `obsidian://open?vault=${encodeURIComponent(vaultName)}&file=${encodeURIComponent(it.id)}`;
  showPanel(head + media + `<div class="md">${mdToHtml(content, it)}</div>
    <div class="section-title">Constellations · ${conns.length}</div>${connHtml}
    <div class="actions"><button class="btn primary" data-act="edit" data-id="${esc(it.id)}">Edit</button>
    ${store.mode === 'server' ? `<a class="btn" href="${obsidianUrl}">Open in Obsidian</a>` : ''}
    <button class="btn danger" data-act="delete" data-id="${esc(it.id)}">Delete</button></div>`);
  openItem.lastContent = content;
}

function openPlanet(s) {
  if (s.role === 'core') return focusCore(true);
  const p = planets.get(s.name); if (!p) return;
  selectedId = null; halo.visible = false; colorEdges();
  focusOn(() => p.group.position, p.size * 9 + 22);
  const list = items.filter((i) => i.section === s.name).sort((a, b) => b.created.localeCompare(a.created));
  showPanel(`<div class="kicker"><i style="--c:${esc(s.color)}"></i>World · ${esc(s.kind)}</div><h2>${esc(s.body)}</h2>
    <p class="hint" style="color:var(--muted);font-size:13px;margin-top:-4px">Folder <b>${esc(s.name)}/</b> in your vault</p>
    <div class="md">${mdToHtml(s.description || '')}</div>
    <div class="actions"><button class="btn primary" data-act="new" data-section="${esc(s.name)}" data-type="${esc(s.holds)}">+ New ${esc(s.holds)}</button>
    <button class="btn" data-act="upload" data-section="${esc(s.name)}">Upload here</button></div>
    <div class="section-title">In orbit · ${list.length}</div>
    ${list.map((i) => `<button class="conn" data-target="${esc(i.id)}">${TYPE_ICON[i.type] || '•'} ${esc(i.title)}<span class="k" style="color:var(--muted);font-size:11px">${esc(i.created.slice(0, 10))}</span></button>`).join('')
      || `<p class="empty">Nothing in orbit yet.<br>Launch the first ${esc(s.holds)} with the button above.</p>`}`);
}

function openCorePanel() {
  selectedId = null; halo.visible = false; colorEdges();
  const list = items.filter((i) => i.core || !planets.has(i.section));
  showPanel(`<div class="kicker"><i style="--c:#ffb86b"></i>Core</div><h2>Dyson Sphere</h2>
    <div class="md"><p>The star at the centre of your universe, wrapped in a half-built Dyson sphere. Notes about Cosmos itself — <b>Mission Control</b> — orbit here, along with anything saved at the root of the vault.</p></div>
    <div class="section-title">Mission Control · ${list.length}</div>
    ${list.map((i) => `<button class="conn" data-target="${esc(i.id)}">${TYPE_ICON[i.type] || '•'} ${esc(i.title)}</button>`).join('')}`);
}

async function panelAction(act, d) {
  if (act === 'edit') { const it = itemsById.get(d.id); const content = (await store.note(d.id)).content; return openEditor({ it, content }); }
  if (act === 'delete') {
    const it = itemsById.get(d.id);
    if (!confirm(`Move "${it.title}" to the vault's .trash folder?`)) return;
    await store.remove(d.id);
    closePanel(); toast('Moved to .trash'); graphVersion = null; await loadGraph(); return;
  }
  if (act === 'new') return openEditor({ section: d.section, type: d.type });
  if (act === 'upload') { uploadSection = d.section; return $('#file').click(); }
}

// ------------------------------------------------------------------ editor / upload / connect modals
const modal = $('#modal'), sheet = $('#sheet');
function openModal(html) { sheet.innerHTML = html; modal.classList.remove('hidden'); }
function closeModal() { if (!modal.classList.contains('gate')) modal.classList.add('hidden'); }
modal.addEventListener('pointerdown', (e) => { if (e.target === modal) closeModal(); });

function sectionOptions(selected) {
  return sections.map((s) => `<option value="${esc(s.name)}" ${s.name === selected ? 'selected' : ''}>${esc(s.role === 'core' ? 'Dyson Sphere' : s.body)} — ${esc(s.name)}</option>`).join('');
}
function defaultSection(type) {
  const s = sections.find((x) => x.holds === type && x.role !== 'core') || sections.find((x) => x.holds === 'note' && x.role !== 'core') || sections[0];
  return s?.name || '';
}

function openEditor({ it, content = '', section, type = 'note' }) {
  const isNew = !it;
  section = section || defaultSection(type);
  openModal(`<h3>${isNew ? (type === 'idea' ? '💡 New idea' : '📝 New ' + esc(type)) : 'Edit'}</h3>
    <input id="edTitle" placeholder="Title" value="${esc(it ? it.title : '')}">
    ${isNew ? `<select id="edSection">${sectionOptions(section)}</select>` : ''}
    <p class="hint">Markdown. Use [[Note name]] to link, #tags to group. Cosmos adds similar-meaning links automatically.</p>
    <textarea id="edBody" placeholder="Write your thought…">${esc(content)}</textarea>
    <div class="actions"><button class="btn primary" id="edSave">Save</button><button class="btn" id="edCancel">Cancel</button></div>`);
  $('#edCancel').onclick = () => { localStorage.removeItem('cosmos.draft'); closeModal(); };
  const saveDraft = () => localStorage.setItem('cosmos.draft', JSON.stringify({ id: it?.id, section, type, title: $('#edTitle').value, content: $('#edBody').value }));
  $('#edTitle').oninput = saveDraft; $('#edBody').oninput = saveDraft;
  setTimeout(() => (isNew ? $('#edTitle') : $('#edBody')).focus(), 50);
  $('#edSave').onclick = async () => {
    const payload = isNew
      ? { section: $('#edSection').value, title: $('#edTitle').value || 'Untitled', content: $('#edBody').value, type }
      : { id: it.id, title: $('#edTitle').value || it.title, content: $('#edBody').value };
    try {
      const r = await store.saveNote(payload); localStorage.removeItem('cosmos.draft');
      closeModal(); toast('Saved ✦'); graphVersion = null; await loadGraph();
      const n = itemsById.get(r.id); if (n) openItem(n);
    } catch (e) { toast('Save failed: ' + e.message); }
  };
}

let uploadSection = null;
$('#file').addEventListener('change', (e) => {
  const files = [...e.target.files]; e.target.value = '';
  if (!files.length) return;
  const kind = files[0].type.startsWith('video') ? 'video' : 'photo';
  const sec = uploadSection || defaultSection(kind); uploadSection = null;
  openModal(`<h3>Launch ${files.length} ${files.length > 1 ? 'objects' : 'object'} into orbit</h3>
    <select id="upSection">${sectionOptions(sec)}</select>
    <input id="upCaption" placeholder="Caption — words and #tags help Cosmos connect it">
    <p class="hint">${files.map((f) => esc(f.name) + ' · ' + (f.size / 1e6).toFixed(1) + ' MB').join('<br>')}</p>
    <div class="hint" id="upProgress"></div>
    <div class="actions"><button class="btn primary" id="upGo">Upload</button><button class="btn" id="upCancel">Cancel</button></div>`);
  $('#upCancel').onclick = closeModal;
  $('#upGo').onclick = async () => {
    $('#upGo').disabled = true; let last = null;
    for (const [i, f] of files.entries()) {
      try { last = await store.upload(f, $('#upSection').value, $('#upCaption').value, (p) => { $('#upProgress').textContent = `Uploading ${i + 1}/${files.length} — ${Math.round(p * 100)}%`; }); }
      catch (err) { toast('Upload failed: ' + err.message); }
    }
    closeModal(); toast('In orbit ✦'); graphVersion = null; await loadGraph();
    if (last) { const n = itemsById.get(last.id); if (n) openItem(n); }
  };
});
async function qrImage(text) {
  try { const QR = (await import('https://esm.sh/qrcode@1.5.4')).default; return `<img src="${await QR.toDataURL(text, { margin: 1, width: 440 })}">`; }
  catch (e) { return ''; }
}
async function openSettings() {
  if (store.mode === 'server') {
    const st = await store.settings().catch(() => ({}));
    const desktop = !!window.pywebview;
    openModal(`<h3>⚙ Settings</h3>
      <div class="section-title" style="margin-top:0">Vault folder (on this PC)</div>
      <div class="url">${esc(st.vault || '?')}</div>
      <p class="hint">Cosmos and Obsidian both read this folder. Put it inside your Google Drive folder and your iPhone can reach it with the PC switched off.</p>
      ${desktop ? '<div class="actions" style="margin-top:0"><button class="btn" id="sPick">Choose another folder…</button></div>' : ''}
      <div class="section-title">Cosmos on your iPhone</div>
      ${config.publicUrl ? `<p class="hint">Scan with the iPhone camera, open in Safari, then <b>Share → Add to Home Screen</b>.</p><div class="qr" id="sQr">…</div><div class="url">${esc(config.publicUrl)}</div>`
        : '<p class="hint">Not set up yet — see the note <b>iPhone and other devices</b> in Mission Control.</p>'}
      <div class="actions"><button class="btn" id="sClose">Close</button></div>`);
    if (config.publicUrl) qrImage(config.publicUrl).then((h) => { const q = $('#sQr'); if (q) q.innerHTML = h || ''; });
    if (desktop) $('#sPick').onclick = async () => { const r = await window.pywebview.api.pick_vault(); if (r) { toast('Vault changed ✦'); closeModal(); graphVersion = null; sections = []; await loadGraph(); } };
  } else {
    openModal(`<h3>⚙ Settings</h3>
      <p class="hint">Connected to the <b>${esc(config.driveFolder)}</b> folder in your Google Drive. Everything you add here syncs to your PC through Google Drive.</p>
      <div class="actions"><button class="btn" id="sOut">Sign out</button><button class="btn" id="sClose">Close</button></div>`);
    $('#sOut').onclick = () => store.signOut();
  }
  $('#sClose').onclick = closeModal;
}

// ------------------------------------------------------------------ FAB, search, legend
const fab = $('#fab'), fabMenu = $('#fabMenu');
fab.onclick = () => { fabMenu.classList.toggle('hidden'); fab.classList.toggle('open'); };
fabMenu.querySelectorAll('button').forEach((b) => b.onclick = () => {
  fabMenu.classList.add('hidden'); fab.classList.remove('open');
  const a = b.dataset.act;
  if (a === 'note') openEditor({ type: 'note' });
  if (a === 'idea') openEditor({ type: 'idea' });
  if (a === 'upload') $('#file').click();
  if (a === 'settings') openSettings();
});

let matchSet = null, results = [], activeResult = 0;
const searchEl = $('#search'), resultsEl = $('#results');
function runSearch() {
  const q = searchEl.value.trim().toLowerCase();
  if (!q) { matchSet = null; resultsEl.classList.add('hidden'); applyMatchScale(); colorEdges(); return; }
  const tagQ = q.startsWith('#') ? q.slice(1) : null;
  results = items.map((it) => {
    let s = 0;
    if (tagQ !== null) s = it.tags.some((t) => t.startsWith(tagQ)) ? 2 : 0;
    else { const t = it.title.toLowerCase(); if (t.startsWith(q)) s += 4; else if (t.includes(q)) s += 3; if (it.tags.some((x) => x.includes(q))) s += 1.5; if (it.excerpt.toLowerCase().includes(q)) s += 1; }
    return { it, s };
  }).filter((r) => r.s > 0).sort((a, b) => b.s - a.s);
  matchSet = new Set(results.map((r) => r.it.id)); activeResult = 0;
  resultsEl.innerHTML = results.slice(0, 8).map((r, i) => `<button data-i="${i}" class="${i === 0 ? 'active' : ''}">${TYPE_ICON[r.it.type] || '•'} ${esc(r.it.title)}<small>${esc(sectionOf(r.it)?.body || 'Dyson Sphere')}</small></button>`).join('')
    || '<div style="padding:10px;color:var(--muted);font-size:13px">Nothing in this universe yet.</div>';
  resultsEl.classList.remove('hidden');
  resultsEl.querySelectorAll('button').forEach((b) => b.onclick = () => pickResult(+b.dataset.i));
  applyMatchScale(); colorEdges();
}
function pickResult(i) { const r = results[i]; if (!r) return; resultsEl.classList.add('hidden'); searchEl.blur(); openItem(r.it); }
function applyMatchScale() { for (const o of itemObjs.values()) o.obj.scale.setScalar(o.base * (matchSet && !matchSet.has(o.it.id) ? 0.45 : matchSet ? 1.5 : 1)); }
searchEl.addEventListener('input', runSearch);
searchEl.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') pickResult(activeResult);
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { activeResult = Math.max(0, Math.min(Math.min(results.length, 8) - 1, activeResult + (e.key === 'ArrowDown' ? 1 : -1))); resultsEl.querySelectorAll('button').forEach((b, i) => b.classList.toggle('active', i === activeResult)); e.preventDefault(); }
  if (e.key === 'Escape') { searchEl.value = ''; runSearch(); searchEl.blur(); }
});
searchEl.addEventListener('focus', () => searchEl.value && runSearch());

$('#legend').querySelectorAll('input').forEach((cb) => cb.onchange = () => { cb.checked ? enabledKinds.add(cb.dataset.kind) : enabledKinds.delete(cb.dataset.kind); colorEdges(); });
let paused = false;
$('#pause').onclick = () => { paused = !paused; $('#pause').textContent = paused ? '▶ Orbits' : '⏸ Orbits'; };
$('#home').onclick = goHome;

function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.remove('hidden'); clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.add('hidden'), 2600); }

// ------------------------------------------------------------------ picking
const ray = new THREE.Raycaster(); const pointer = new THREE.Vector2(); let pointerMoved = false, hovered = null, downAt = null;
const tooltip = $('#tooltip');
canvas.addEventListener('pointermove', (e) => { pointer.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1); pointerMoved = true; tooltip.style.left = e.clientX + 'px'; tooltip.style.top = e.clientY + 'px'; });
canvas.addEventListener('pointerdown', (e) => {
  downAt = [e.clientX, e.clientY]; resultsEl.classList.add('hidden');
  if (!fabMenu.classList.contains('hidden')) { fabMenu.classList.add('hidden'); fab.classList.remove('open'); }
  if (focus?.release) focus = null;
});
canvas.addEventListener('pointerup', (e) => {
  if (!downAt || Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) > 6) return;
  pointer.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  const hit = pick();
  if (hit?.userData.item) openItem(hit.userData.item);
  else if (hit?.userData.section) openPlanet(hit.userData.section);
  else if (hit?.userData.core) focusCore(true);
});
star.userData.core = true;
function pick() {
  ray.setFromCamera(pointer, camera); ray.params.Points = { threshold: 0 };
  const targets = [...pickables, ...[...planets.values()].map((p) => p.mesh), star];
  const h = ray.intersectObjects(targets, false)[0];
  return h?.object;
}

// ------------------------------------------------------------------ loop
const clock = new THREE.Clock(); let simT = 0;
const tmpQ = new THREE.Vector3();
function tick() {
  const dt = Math.min(clock.getDelta(), 0.05); const t = clock.elapsedTime;
  if (!paused) simT += dt;
  starMat.uniforms.t.value = t; if (sky.stars) sky.stars.userData.mat.uniforms.t.value = t;
  shell.rotation.y = t * 0.04; shell.rotation.x = Math.sin(t * 0.05) * 0.1;
  rings.forEach((r, i) => { r.g.rotation.y = simT * r.speed * (i % 2 ? -1 : 1); });

  for (const p of planets.values()) {
    const a = p.phase + simT * p.w;
    p.group.position.set(Math.cos(a) * p.R, 0, Math.sin(a) * p.R).applyEuler(p.tilt);
    p.mesh.rotation.y = simT * 0.08; p.mesh.material.uniforms.t.value = t;
  }
  for (const o of itemObjs.values()) {
    const a = o.phase + simT * o.w;
    tmpQ.set(Math.cos(a) * o.r, 0, Math.sin(a) * o.r).applyQuaternion(o.q);
    o.pos.copy(o.planet ? o.planet.group.position : core.position).add(tmpQ);
    o.obj.position.copy(o.pos);
    if (o.obj.isMesh) { o.obj.rotation.y = t * 0.6; o.obj.rotation.x = t * 0.3; }
  }
  updateEdges();
  if (selectedId && itemObjs.has(selectedId)) {
    const o = itemObjs.get(selectedId); halo.position.copy(o.pos); halo.scale.setScalar((o.it.media ? 4.0 : 2.4) * (1 + Math.sin(t * 3) * 0.06));
    selLabel.position.copy(o.pos); selLabel.position.y += o.it.media ? 2.4 : 1.4;
    if (selLabelEl.textContent !== o.it.title) selLabelEl.textContent = o.it.title;
    selLabel.visible = true;
  } else selLabel.visible = false;
  updatePulses(t);

  if (focus) {
    const target = focus.getPos();
    const offset = camera.position.clone().sub(controls.target);
    controls.target.lerp(target, 0.07);
    const len = offset.length(); offset.setLength(len + (focus.dist - len) * 0.05);
    camera.position.copy(controls.target).add(offset);
    if (focus.release && Math.abs(len - focus.dist) < 2) focus = null;
  }
  controls.update();

  if (pointerMoved && !isMobile) {
    pointerMoved = false; const h = pick(); const it = h?.userData.item; const s = h?.userData.section;
    hovered = h; canvas.style.cursor = h ? 'pointer' : 'grab';
    if (it) { tooltip.innerHTML = `${TYPE_ICON[it.type] || '•'} ${esc(it.title)}<small>${esc(sectionOf(it)?.body || 'Dyson Sphere')} · ${esc(it.created.slice(0, 10))}</small>`; tooltip.classList.remove('hidden'); }
    else if (s) { tooltip.innerHTML = `${esc(s.body)}<small>${esc(s.name)}</small>`; tooltip.classList.remove('hidden'); }
    else tooltip.classList.add('hidden');
  }
  composer.render(); labelRenderer.render(scene, camera);
  requestAnimationFrame(tick);
}

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight); composer.setSize(innerWidth, innerHeight); labelRenderer.setSize(innerWidth, innerHeight);
});

// ------------------------------------------------------------------ go
function showGate(html) { openModal(html); modal.classList.add('gate'); }
(async () => {
  tick();
  store = await createStore();
  document.body.dataset.mode = store.mode;
  const st = await store.init();
  if (!st.ready) {
    $('#intro').classList.add('gone');
    if (st.reason === 'setup') return showGate(`<h3>Cosmos</h3><p class="hint">This online copy of Cosmos isn't connected to Google Drive yet. Follow the note <b>iPhone and other devices</b> in Mission Control to finish the one-time setup.</p>`);
    if (st.reason === 'signin') {
      showGate(`<div class="gate-inner"><div class="intro-ring still"></div><h3>Welcome to your universe</h3>
        <p class="hint">Sign in with the Google account that holds your <b>${esc(config.driveFolder)}</b> folder.</p>
        <button class="btn primary big" id="gSign">Sign in with Google</button></div>`);
      $('#gSign').onclick = () => store.signIn(false);
    }
    return;
  }
  try { await loadGraph(); } catch (e) { toast('Could not load your universe: ' + e.message); }
  focus = { getPos: () => core.position, dist: isMobile ? 400 : 310, release: true };
  setTimeout(() => $('#intro').classList.add('gone'), 300);
  setInterval(() => { if (!document.hidden) loadGraph().catch(() => {}); }, store.pollMs);
  const draft = JSON.parse(localStorage.getItem('cosmos.draft') || 'null');
  if (draft && (draft.title || draft.content)) { openEditor({ it: draft.id ? itemsById.get(draft.id) : undefined, content: draft.content, section: draft.section, type: draft.type }); $('#edTitle').value = draft.title; toast('Restored your unsaved draft'); }
})();
