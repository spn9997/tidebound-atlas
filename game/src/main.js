// Tidebound Atlas entry point: keyboard + mouse input, the frame loop,
// screen switching (title / play / atlas map / pause / help) and the
// reproducible ?scene=1..4 screenshot setups used for the entry's images.

import { generateWorld, TILE } from './world.js';
import { createState, update, interact, toggleVehicle, setWaypoint, applyScene, refreshRoute } from './state.js';
import { render } from './render.js';
import { GameAudio } from './audio.js';

const VIEW_W = 1280, VIEW_H = 720;
const canvas = document.getElementById('game');
canvas.width = VIEW_W;
canvas.height = VIEW_H;
const ctx = canvas.getContext('2d');

const params = new URLSearchParams(location.search);
const world = generateWorld(params.get('seed') || undefined);
const state = createState(world);
const audio = new GameAudio();

const sceneParam = params.get('scene') ?? params.get('shot');
if (sceneParam !== null) {
  const named = { title: 0, cover: 1, map: 2, boat: 3, complete: 4 };
  const scene = named[sceneParam] ?? Number(sceneParam);
  if (Number.isInteger(scene) && scene >= 0 && scene <= 4) applyScene(state, scene);
  if (params.get('live') === '1') state.frozen = false;
}

const keys = new Set();
const mouse = { x: VIEW_W / 2, y: VIEW_H / 2, down: false };

function startGame() {
  if (state.screen !== 'title') return;
  state.screen = 'play';
  state.frozen = false;
  audio.ensure();
}

addEventListener('keydown', (e) => {
  const key = e.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(key)) e.preventDefault();
  if (e.repeat) return;
  keys.add(key);
  audio.ensure();
  if (state.screen === 'title') { if (key === 'enter' || key === ' ') startGame(); return; }
  if (key === 'm') state.screen = state.screen === 'map' ? 'play' : 'map';
  else if (key === 'p' || (key === 'escape' && state.screen !== 'map')) {
    state.screen = state.screen === 'pause' ? 'play' : 'pause';
  } else if (key === 'escape' && state.screen === 'map') state.screen = 'play';
  else if (key === 'h') state.screen = state.screen === 'help' ? 'play' : 'help';
  else if (key === 'n') audio.toggleMute();
  else if (state.screen === 'play' && key === 'e') interact(state);
  else if (state.screen === 'play' && key === 'f') toggleVehicle(state);
  else if (state.screen === 'play' && key === 'q') { state.routeMode = 'quest'; refreshRoute(state, true); }
});
addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
addEventListener('blur', () => keys.clear());

function canvasPoint(e) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: (e.clientX - rect.left) * (VIEW_W / rect.width),
    y: (e.clientY - rect.top) * (VIEW_H / rect.height),
  };
}
canvas.addEventListener('mousemove', (e) => Object.assign(mouse, canvasPoint(e)));
canvas.addEventListener('mousedown', (e) => {
  audio.ensure();
  const pt = canvasPoint(e);
  Object.assign(mouse, pt, { down: true });
  if (state.screen === 'title') { startGame(); return; }
  if (state.screen === 'map') {
    // Clicking the atlas plots a waypoint (map panel geometry mirrors render.js).
    const mapX = (VIEW_W - 880) / 2 + 46, mapY = (VIEW_H - 640) / 2 + 92;
    const tx = (pt.x - mapX) / 660 * 220, ty = (pt.y - mapY) / 480 * 160;
    if (tx >= 0 && ty >= 0 && tx <= 220 && ty <= 160) {
      setWaypoint(state, tx * TILE, ty * TILE);
      state.screen = 'play';
    }
    return;
  }
  if (state.screen === 'play' && state._cam) {
    // Click near the courier interacts; click far away plots a waypoint.
    const wx = pt.x + state._cam.x, wy = pt.y + state._cam.y;
    const nearPlayer = Math.hypot(wx - state.player.x, wy - state.player.y) < TILE * 3;
    if (nearPlayer) interact(state);
    else setWaypoint(state, wx, wy);
  }
});
addEventListener('mouseup', () => { mouse.down = false; });

function readInput() {
  const left = keys.has('a') || keys.has('arrowleft');
  const right = keys.has('d') || keys.has('arrowright');
  const up = keys.has('w') || keys.has('arrowup');
  const down = keys.has('s') || keys.has('arrowdown');
  const cam = state._cam || { x: state.player.x - VIEW_W / 2, y: state.player.y - VIEW_H / 2 };
  const aimAngle = Math.atan2(mouse.y + cam.y - state.player.y, mouse.x + cam.x - state.player.x);
  return {
    x: (right ? 1 : 0) - (left ? 1 : 0),
    y: (down ? 1 : 0) - (up ? 1 : 0),
    sprint: keys.has('shift'),
    dash: keys.has(' '),
    aimAngle,
  };
}

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (state.screen === 'play' || state.screen === 'title') {
    update(state, state.screen === 'title' ? dt * 0.35 : dt, state.screen === 'play' ? readInput() : {});
  }
  while (state.events.length) audio.play(state.events.shift());
  render(ctx, state, VIEW_W, VIEW_H);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Exposed for play-testing in the browser console; harmless in normal play.
window.__tidebound = { state, world };
