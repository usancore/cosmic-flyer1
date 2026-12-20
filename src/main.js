import * as THREE from 'three';
import { Muxer, ArrayBufferTarget } from 'mp4-muxer';

// --- Hide Splash Screen ---
setTimeout(() => {
  const splash = document.getElementById('splash-screen');
  if (splash) splash.classList.add('hidden');
}, 1400);

// --- Global State ---
const state = {
  layers: [],
  selectedId: null,
  waypoints: [],
  isPlayingPath: false,
  pathCurve: null,
  pathProgress: 0,
  targetYaw: 0,
  currentYaw: 0,
  cameraZ: 7.5,
  resW: 1080,
  resH: 1920,
  lastExportedMp4Blob: null,
  audioBuffer: null,
  audioFadeIn: 1.5,
  audioFadeOut: 1.5,
};

let layerCounter = 1;

// --- Three.js Scene Setup ---
const canvas = document.getElementById('gl-canvas');
const stageWrap = document.getElementById('stage-wrap');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

const scene = new THREE.Scene();
scene.background = new THREE.Color('#060913');
scene.fog = new THREE.FogExp2('#060913', 0.03);

const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 100);
camera.position.set(0, 0, state.cameraZ);

const stageGroup = new THREE.Group();
scene.add(stageGroup);

// Ambient + subtle rim lights
scene.add(new THREE.AmbientLight(0xffffff, 1.1));
const keyLight = new THREE.DirectionalLight(0x38bdf8, 0.8);
keyLight.position.set(4, 6, 8);
scene.add(keyLight);

// --- 360° 4-Wall Cylindrical/Box Stage ---
const wallColors = ['#0f172a', '#1e1b4b', '#172554', '#2e1065'];
const wallTitles = ['SEC 1 • 0°', 'SEC 2 • 90°', 'SEC 3 • 180°', 'SEC 4 • 270°'];
const wallDist = 11;

function makeWallTexture(title, bgHex) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');
  const grad = ctx.createLinearGradient(0, 0, 512, 512);
  grad.addColorStop(0, bgHex);
  grad.addColorStop(1, '#05070d');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  // Subtle grid
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.12)';
  ctx.lineWidth = 2;
  for (let i = 0; i <= 512; i += 64) {
    ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, 512); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(512, i); ctx.stroke();
  }

  ctx.fillStyle = 'rgba(148, 163, 184, 0.35)';
  ctx.font = 'bold 28px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(title, 256, 60);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

wallColors.forEach((col, i) => {
  const mat = new THREE.MeshBasicMaterial({ map: makeWallTexture(wallTitles[i], col), side: THREE.DoubleSide });
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(22, 14), mat);
  const angle = (i * Math.PI) / 2;
  plane.position.set(Math.sin(angle) * wallDist, 0, -Math.cos(angle) * wallDist);
  plane.rotation.y = angle;
  plane.userData = { isBackground: true };
  stageGroup.add(plane);
});

// Subtle stars
const starGeo = new THREE.BufferGeometry();
const starCount = 300;
const starPos = new Float32Array(starCount * 3);
for (let i = 0; i < starCount * 3; i++) {
  starPos[i] = (Math.random() - 0.5) * 35;
}
starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
stageGroup.add(new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0x38bdf8, size: 0.08 })));

// --- Resize Handler ---
function resizeRenderer() {
  const w = stageWrap.clientWidth || 360;
  const h = stageWrap.clientHeight || 400;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resizeRenderer);
resizeRenderer();

// --- Layer Helpers ---
function addLayer(name, mesh, isBg = false) {
  const id = `layer_${layerCounter++}`;
  mesh.userData.layerId = id;
  stageGroup.add(mesh);
  const entry = {
    id,
    name,
    mesh,
    locked: isBg,
    visible: true,
    isBg,
  };
  state.layers.push(entry);
  selectLayer(id);
  renderLayersList();
  return entry;
}

function selectLayer(id) {
  state.selectedId = id;
  const layer = state.layers.find((l) => l.id === id);
  if (layer) {
    document.getElementById('ctrl-z').value = layer.mesh.position.z.toFixed(1);
    document.getElementById('val-z').textContent = layer.mesh.position.z.toFixed(1);
    document.getElementById('ctrl-scale').value = layer.mesh.scale.x.toFixed(2);
    document.getElementById('val-scale').textContent = layer.mesh.scale.x.toFixed(2);
    const deg = Math.round(THREE.MathUtils.radToDeg(layer.mesh.rotation.y));
    document.getElementById('ctrl-roty').value = deg;
    document.getElementById('val-roty').textContent = `${deg}°`;
  }
  renderLayersList();
}

function renderLayersList() {
  const ul = document.getElementById('layers-list');
  ul.innerHTML = '';
  state.layers.slice().reverse().forEach((l) => {
    const li = document.createElement('li');
    li.className = `layer-item ${l.id === state.selectedId ? 'selected' : ''}`;
    li.innerHTML = `
      <span>${l.name}</span>
      <div class="layer-actions">
        <button class="icon-btn" data-act="lock" title="Bloquear">${l.locked ? '🔒' : '🔓'}</button>
        <button class="icon-btn" data-act="vis" title="Visibilidad">${l.visible ? '👁️' : '🚫'}</button>
      </div>
    `;
    li.addEventListener('click', (e) => {
      const act = e.target.getAttribute('data-act');
      if (act === 'lock') {
        l.locked = !l.locked;
        renderLayersList();
      } else if (act === 'vis') {
        l.visible = !l.visible;
        l.mesh.visible = l.visible;
        renderLayersList();
      } else {
        selectLayer(l.id);
      }
    });
    ul.appendChild(li);
  });
}

// --- Create 2.5D Text Plane ---
function createTextLayer(text = 'ANDROMEDA 2027') {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 160;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 512, 160);
  ctx.fillStyle = 'rgba(16, 20, 35, 0.72)';
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 4;
  ctx.roundRect(12, 20, 488, 120, 18);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 42px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 256, 80);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 1.15), mat);
  mesh.position.set(0, 0, 1.2);
  addLayer(`Texto: ${text.slice(0, 12)}`, mesh);
}

// --- Chroma Key Shader Material for Green Screen Video ---
function createChromaMaterial(videoTex) {
  return new THREE.ShaderMaterial({
    uniforms: {
      map: { value: videoTex },
      keyColor: { value: new THREE.Color(0x00ff00) },
      similarity: { value: 0.42 },
      smoothness: { value: 0.12 },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform sampler2D map;
      uniform vec3 keyColor;
      uniform float similarity;
      uniform float smoothness;
      varying vec2 vUv;
      void main() {
        vec4 tex = texture2D(map, vUv);
        float d = distance(tex.rgb, keyColor);
        float alpha = smoothstep(similarity, similarity + smoothness, d);
        gl_FragColor = vec4(tex.rgb, tex.a * alpha);
      }
    `,
    transparent: true,
    side: THREE.DoubleSide,
  });
}

// --- Demo Scene ---
function loadDemoScene() {
  state.layers.forEach((l) => stageGroup.remove(l.mesh));
  state.layers = [];

  // Ring portal
  const c = document.createElement('canvas');
  c.width = 512; c.height = 512;
  const ctx = c.getContext('2d');
  ctx.strokeStyle = '#a855f7';
  ctx.lineWidth = 24;
  ctx.beginPath(); ctx.arc(256, 256, 180, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 8;
  ctx.beginPath(); ctx.arc(256, 256, 145, 0, Math.PI * 2); ctx.stroke();
  const portalTex = new THREE.CanvasTexture(c);
  portalTex.colorSpace = THREE.SRGBColorSpace;
  const portal = new THREE.Mesh(
    new THREE.PlaneGeometry(4.2, 4.2),
    new THREE.MeshBasicMaterial({ map: portalTex, transparent: true, side: THREE.DoubleSide })
  );
  portal.position.set(0, 0, -1.2);
  addLayer('Portal 2.5D', portal);

  createTextLayer('COSMIC FLYER');
  const bgBadge = new THREE.Mesh(
    new THREE.PlaneGeometry(6, 3.2),
    new THREE.MeshBasicMaterial({ color: 0x1e293b, transparent: true, opacity: 0.45, side: THREE.DoubleSide })
  );
  bgBadge.position.set(0, 0, -3.5);
  addLayer('Fondo Escena', bgBadge, true);
}

loadDemoScene();

// --- Touch Gestures (1 finger drag layer / orbit bg, 2 fingers pinch-zoom) ---
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
let activePointers = new Map();
let draggingLayer = null;
let orbiting = false;
let prevTouch = { x: 0, y: 0 };
let prevPinchDist = null;

function updatePointer(clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
}

canvas.addEventListener('pointerdown', (e) => {
  canvas.setPointerCapture(e.pointerId);
  activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

  if (activePointers.size === 1) {
    updatePointer(e.clientX, e.clientY);
    raycaster.setFromCamera(pointer, camera);
    const meshes = state.layers.filter((l) => l.visible).map((l) => l.mesh);
    const hits = raycaster.intersectObjects(meshes, false);
    if (hits.length > 0) {
      const hitLayer = state.layers.find((l) => l.id === hits[0].object.userData.layerId);
      if (hitLayer) {
        selectLayer(hitLayer.id);
        if (!hitLayer.locked) {
          draggingLayer = hitLayer;
          orbiting = false;
        } else {
          orbiting = true;
        }
      }
    } else {
      orbiting = true;
    }
    prevTouch = { x: e.clientX, y: e.clientY };
  }
});

canvas.addEventListener('pointermove', (e) => {
  if (!activePointers.has(e.pointerId)) return;
  activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

  if (activePointers.size === 2) {
    const pts = Array.from(activePointers.values());
    const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
    if (prevPinchDist !== null) {
      const delta = (prevPinchDist - dist) * 0.025;
      state.cameraZ = THREE.MathUtils.clamp(state.cameraZ + delta, 2.5, 14);
      camera.position.z = state.cameraZ;
    }
    prevPinchDist = dist;
    return;
  }

  const dx = e.clientX - prevTouch.x;
  const dy = e.clientY - prevTouch.y;
  prevTouch = { x: e.clientX, y: e.clientY };

  if (draggingLayer && !draggingLayer.locked) {
    draggingLayer.mesh.position.x += dx * 0.012;
    draggingLayer.mesh.position.y -= dy * 0.012;
  } else if (orbiting) {
    state.targetYaw += dx * 0.008;
  }
});

function endPointer(e) {
  activePointers.delete(e.pointerId);
  if (activePointers.size < 2) prevPinchDist = null;
  if (activePointers.size === 0) {
    draggingLayer = null;
    orbiting = false;
  }
}
canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);

// --- Sequence Buttons (0°, 90°, 180°, 270°) ---
document.querySelectorAll('.seq-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.seq-btn').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    const idx = Number(btn.dataset.seq);
    state.targetYaw = (idx * Math.PI) / 2;
  });
});

// --- UI Mode Switching ---
const btnStudio = document.getElementById('btn-mode-studio');
const btnAudio = document.getElementById('btn-mode-audio');
const panelStudio = document.getElementById('mode-studio');
const panelAudio = document.getElementById('mode-audio');

btnStudio.addEventListener('click', () => {
  btnStudio.classList.add('active');
  btnAudio.classList.remove('active');
  panelStudio.classList.add('active');
  panelAudio.classList.remove('active');
  resizeRenderer();
});
btnAudio.addEventListener('click', () => {
  btnAudio.classList.add('active');
  btnStudio.classList.remove('active');
  panelAudio.classList.add('active');
  panelStudio.classList.remove('active');
});

// --- Bottom Sheet Tabs ---
document.querySelectorAll('.sheet-tab').forEach((tab) => {
  tab.addEventListener('click', () => {
    document.querySelectorAll('.sheet-tab').forEach((t) => t.classList.remove('active'));
    document.querySelectorAll('.tab-pane').forEach((p) => p.classList.remove('active'));
    tab.classList.add('active');
    document.getElementById(`tab-${tab.dataset.tab}`).classList.add('active');
  });
});

// --- Quick Actions ---
document.getElementById('btn-frame').addEventListener('click', () => {
  state.cameraZ = 7.5;
  state.targetYaw = 0;
  camera.position.set(0, 0, state.cameraZ);
});

document.getElementById('btn-lock-bg').addEventListener('click', () => {
  state.layers.forEach((l) => { if (l.isBg) l.locked = true; });
  renderLayersList();
});

document.getElementById('btn-add-wp').addEventListener('click', () => {
  state.waypoints.push(camera.position.clone());
  document.getElementById('wp-count').textContent = `Puntos de ruta personalizados: ${state.waypoints.length}`;
});

document.getElementById('btn-clear-wp').addEventListener('click', () => {
  state.waypoints = [];
  state.isPlayingPath = false;
  document.getElementById('wp-count').textContent = 'Puntos de ruta personalizados: 0';
});

document.getElementById('btn-preset-z').addEventListener('click', () => {
  state.pathCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-2.4, 0.4, 8.2),
    new THREE.Vector3(0, 0, 2.2),
    new THREE.Vector3(2.2, -0.3, -2.2),
    new THREE.Vector3(-1.5, 0.2, 6.8),
  ]);
  state.pathProgress = 0;
  state.isPlayingPath = true;
});

document.getElementById('btn-preset-360').addEventListener('click', () => {
  state.isPlayingPath = false;
  state.targetYaw += Math.PI * 2;
});

document.getElementById('btn-play-path').addEventListener('click', () => {
  if (state.waypoints.length >= 2) {
    state.pathCurve = new THREE.CatmullRomCurve3(state.waypoints);
    state.pathProgress = 0;
    state.isPlayingPath = true;
  } else {
    document.getElementById('btn-preset-z').click();
  }
});

// --- Sliders ---
document.getElementById('ctrl-z').addEventListener('input', (e) => {
  const v = parseFloat(e.target.value);
  document.getElementById('val-z').textContent = v.toFixed(1);
  const l = state.layers.find((x) => x.id === state.selectedId);
  if (l) l.mesh.position.z = v;
});
document.getElementById('ctrl-scale').addEventListener('input', (e) => {
  const v = parseFloat(e.target.value);
  document.getElementById('val-scale').textContent = v.toFixed(2);
  const l = state.layers.find((x) => x.id === state.selectedId);
  if (l) l.mesh.scale.set(v, v, 1);
});
document.getElementById('ctrl-roty').addEventListener('input', (e) => {
  const deg = parseFloat(e.target.value);
  document.getElementById('val-roty').textContent = `${deg}°`;
  const l = state.layers.find((x) => x.id === state.selectedId);
  if (l) l.mesh.rotation.y = THREE.MathUtils.degToRad(deg);
});

// --- Resolution Presets ---
document.querySelectorAll('.res-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.res-btn').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    state.resW = Number(btn.dataset.w);
    state.resH = Number(btn.dataset.h);
    document.getElementById('res-label').textContent = `Resolución activa: ${state.resW}×${state.resH} px`;
  });
});

// --- Dock Importers ---
const inputPng = document.getElementById('input-png');
const inputSvg = document.getElementById('input-svg');
const inputVideo = document.getElementById('input-video');

document.getElementById('dock-png').addEventListener('click', () => inputPng.click());
document.getElementById('dock-svg').addEventListener('click', () => inputSvg.click());
document.getElementById('dock-text').addEventListener('click', () => createTextLayer('NUEVO TEXTO'));
document.getElementById('dock-video').addEventListener('click', () => inputVideo.click());
document.getElementById('dock-demo').addEventListener('click', loadDemoScene);

function handleImageImport(file, label) {
  if (!file) return;
  const url = URL.createObjectURL(file);
  new THREE.TextureLoader().load(url, (tex) => {
    tex.colorSpace = THREE.SRGBColorSpace;
    const aspect = tex.image.width / Math.max(1, tex.image.height);
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(3 * aspect, 3),
      new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.DoubleSide })
    );
    mesh.position.set(0, 0, 1.5);
    addLayer(`${label}: ${file.name.slice(0, 10)}`, mesh);
  });
}

inputPng.addEventListener('change', (e) => handleImageImport(e.target.files[0], 'PNG'));
inputSvg.addEventListener('change', (e) => handleImageImport(e.target.files[0], 'SVG'));

inputVideo.addEventListener('change', (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const vid = document.createElement('video');
  vid.src = URL.createObjectURL(file);
  vid.loop = true;
  vid.muted = true;
  vid.playsInline = true;
  vid.play();
  const vTex = new THREE.VideoTexture(vid);
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 1.8), createChromaMaterial(vTex));
  mesh.position.set(0, 0, 1.8);
  addLayer(`Chroma: ${file.name.slice(0, 9)}`, mesh);
});

// --- WebCodecs + mp4-muxer MP4 Export ---
async function exportMP4() {
  const overlay = document.getElementById('export-overlay');
  const status = document.getElementById('export-status');
  const fill = document.getElementById('export-fill');
  overlay.classList.remove('hidden');
  fill.style.width = '0%';

  if (typeof VideoEncoder === 'undefined') {
    status.textContent = 'WebCodecs no está disponible en este WebView.';
    setTimeout(() => overlay.classList.add('hidden'), 2200);
    return;
  }

  const width = canvas.width - (canvas.width % 2);
  const height = canvas.height - (canvas.height % 2);
  const fps = 30;
  const totalFrames = 90; // 3 seconds preview loop

  const target = new ArrayBufferTarget();
  const muxer = new Muxer({
    target,
    video: { codec: 'avc', width, height },
    fastStart: 'in-memory',
  });

  const encoder = new VideoEncoder({
    output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
    error: (err) => console.error('VideoEncoder error:', err),
  });

  encoder.configure({
    codec: 'avc1.42001f',
    width,
    height,
    bitrate: 2_500_000,
    framerate: fps,
  });

  for (let i = 0; i < totalFrames; i++) {
    stageGroup.rotation.y = (i / totalFrames) * Math.PI * 2;
    renderer.render(scene, camera);

    const frame = new VideoFrame(canvas, { timestamp: (i * 1_000_000) / fps });
    encoder.encode(frame, { keyFrame: i % 30 === 0 });
    frame.close();

    const pct = Math.round(((i + 1) / totalFrames) * 100);
    fill.style.width = `${pct}%`;
    status.textContent = `Codificando MP4 (${pct}%)...`;
    await new Promise((r) => setTimeout(r, 0));
  }

  await encoder.flush();
  muxer.finalize();

  const blob = new Blob([target.buffer], { type: 'video/mp4' });
  state.lastExportedMp4Blob = blob;

  const url = URL.createObjectURL(blob);
  const preview = document.getElementById('audio-video-preview');
  preview.src = url;
  document.getElementById('video-preview-empty').style.display = 'none';

  const a = document.createElement('a');
  a.href = url;
  a.download = `CosmicFlyer-${state.resW}x${state.resH}.mp4`;
  a.click();

  status.textContent = '¡MP4 exportado y cargado en Cabina de Audio!';
  setTimeout(() => overlay.classList.add('hidden'), 1500);
}

document.getElementById('btn-export-mp4').addEventListener('click', exportMP4);

// --- Mode 2: Cabina de Audio ---
const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
const waveCanvas = document.getElementById('waveform-canvas');
const wctx = waveCanvas.getContext('2d');

function drawWaveform(buffer) {
  wctx.clearRect(0, 0, waveCanvas.width, waveCanvas.height);
  if (!buffer) return;
  const data = buffer.getChannelData(0);
  const step = Math.ceil(data.length / waveCanvas.width);
  const amp = waveCanvas.height / 2;
  wctx.strokeStyle = '#38bdf8';
  wctx.lineWidth = 1.5;
  wctx.beginPath();
  for (let i = 0; i < waveCanvas.width; i++) {
    let min = 1.0, max = -1.0;
    for (let j = 0; j < step; j++) {
      const datum = data[i * step + j] || 0;
      if (datum < min) min = datum;
      if (datum > max) max = datum;
    }
    wctx.moveTo(i, (1 + min) * amp);
    wctx.lineTo(i, (1 + max) * amp);
  }
  wctx.stroke();
}

document.getElementById('input-audio').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const arr = await file.arrayBuffer();
  state.audioBuffer = await audioCtx.decodeAudioData(arr);
  drawWaveform(state.audioBuffer);
});

document.getElementById('ctrl-fadein').addEventListener('input', (e) => {
  state.audioFadeIn = parseFloat(e.target.value);
  document.getElementById('val-fadein').textContent = `${state.audioFadeIn.toFixed(1)}s`;
});
document.getElementById('ctrl-fadeout').addEventListener('input', (e) => {
  state.audioFadeOut = parseFloat(e.target.value);
  document.getElementById('val-fadeout').textContent = `${state.audioFadeOut.toFixed(1)}s`;
});

document.getElementById('btn-audio-export').addEventListener('click', () => {
  if (!state.lastExportedMp4Blob) {
    alert('Primero exporta un video MP4 desde el Taller 2.5D.');
    return;
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(state.lastExportedMp4Blob);
  a.download = `CosmicFlyer-Final-Fade${state.audioFadeIn}s.mp4`;
  a.click();
});

// --- Main Render Loop ---
function animate() {
  requestAnimationFrame(animate);

  if (state.isPlayingPath && state.pathCurve) {
    state.pathProgress += 0.006;
    if (state.pathProgress >= 1) {
      state.pathProgress = 0;
      state.isPlayingPath = false;
    } else {
      const p = state.pathCurve.getPointAt(state.pathProgress);
      camera.position.copy(p);
      camera.lookAt(0, 0, -1);
    }
  } else {
    state.currentYaw = THREE.MathUtils.lerp(state.currentYaw, state.targetYaw, 0.08);
    stageGroup.rotation.y = state.currentYaw;
    camera.lookAt(0, 0, 0);
  }

  renderer.render(scene, camera);
}
animate();
