// Emberfall Vale — entry point: the loop, the camera, the screens, and the
// ?shot= scenes the screenshots are taken from. Loads no network resource.
import { VIEW_H, VIEW_W, WORLD_H, WORLD_W } from './config.js';
import { attachInput, createInput } from './input.js';
import { createWorld, resetWorld, stepWorld } from './world.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE, SCREEN_WIN } from './world.js';
import { drawScreen } from './render.js';
import { stageShot } from './shots.js';
import { sfx, toggleMute } from './audio.js';
import { clamp } from './random.js';

const canvas = document.getElementById('game');
const statusEl = document.getElementById('status');
const ctx = canvas.getContext('2d');

function fitCanvas() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = VIEW_W * dpr;
  canvas.height = VIEW_H * dpr;
  canvas.style.width = `${VIEW_W}px`;
  canvas.style.height = `${VIEW_H}px`;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
fitCanvas();
window.addEventListener('resize', fitCanvas);

const params = new URLSearchParams(window.location.search);
const shotName = params.get('shot');
const seedParam = Number(params.get('seed'));
const seed = Number.isFinite(seedParam) && seedParam > 0 ? seedParam : 20261130;

const world = createWorld(seed);
const input = createInput();
attachInput(input, canvas);

const cam = { x: 0, y: 0 };
function centreCamera() {
  cam.x = clamp(world.player.x - VIEW_W / 2, 0, WORLD_W - VIEW_W);
  cam.y = clamp(world.player.y - VIEW_H / 2, 0, WORLD_H - VIEW_H);
}
centreCamera();

let staged = false;
if (shotName) {
  stageShot(shotName, world, cam);
  centreCamera();
  staged = true;
}

let last = performance.now();
function frame(now) {
  const dt = Math.min((now - last) / 1000, 0.05);
  last = now;
  if (!staged) {
    if (world.screen === SCREEN_TITLE && input.pressed.has('Enter')) {
      world.screen = SCREEN_PLAY;
      sfx.dawn();
    } else if ((world.screen === SCREEN_OVER || world.screen === SCREEN_WIN) && input.pressed.has('r')) {
      resetWorld(world);
      world.screen = SCREEN_TITLE;
      centreCamera();
    }
    if (input.pressed.has('m')) toggleMute();
    if (world.screen === SCREEN_PLAY) {
      stepWorld(world, dt, input, cam);
      input.pressed.clear();
    } else {
      input.pressed.clear();
      input.clicked = false;
    }
    // Title screen ambience: the vale breathes behind the menu.
    if (world.screen === SCREEN_TITLE) world.elapsed += dt;
    centreCamera();
  } else {
    // A staged shot is a still frame: let embers and flames animate, but
    // do not advance the simulation, so the capture is reproducible.
    world.elapsed += dt;
  }
  drawScreen(ctx, world, cam, statusEl);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
