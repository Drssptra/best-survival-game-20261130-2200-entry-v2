// Emberfall Vale — deterministic screenshot scenes. Each scene plays the
// real game forward from a fresh seeded world with a simple autopilot (walk
// to the nearest resource, gather it, build when the purse allows, stay near
// firelight at night), then nudges the clock and the cast so the frame shows
// the game at its most complete. The frame is what a short real game looks
// like; the same seed always gives the same frame.
import { CAMPFIRE_FUEL_MAX, COSTS, PLAYER } from './config.js';
import { createWorld, isNight, nearestResource, resetWorld, stepWorld } from './world.js';
import { SCREEN_PLAY } from './world.js';
import { clamp, dist } from './random.js';

const STEP = 1 / 30;

function fakeInput() {
  return { keys: new Set(), pressed: new Set(), mouseX: 640, mouseY: 360, clicked: false };
}

// Walk toward (x, y); hold E when a resource is in range; eat when hungry.
function autopilot(world, input) {
  const p = world.player;
  input.keys.clear();
  const near = nearestResource(world, PLAYER.gatherRange);
  if (near) {
    input.keys.add('e');
    return;
  }
  if (p.hunger < 45 && world.inv.berry > 0) input.pressed.add('q');
  // Build a campfire first, then a shelter, then a torch, when affordable.
  const hasFire = world.structures.some((s) => s.kind === 'campfire');
  const hasShelter = world.structures.some((s) => s.kind === 'shelter');
  if (!hasFire && world.inv.wood >= COSTS.campfire.wood && world.inv.stone >= COSTS.campfire.stone) {
    input.pressed.add('1');
    return;
  }
  if (hasFire && !hasShelter && world.inv.wood >= COSTS.shelter.wood && world.inv.fibre >= COSTS.shelter.fibre) {
    input.pressed.add('2');
    return;
  }
  if (hasFire && !p.torch && world.inv.wood >= COSTS.torch.wood && world.inv.fibre >= COSTS.torch.fibre) {
    input.pressed.add('3');
    return;
  }
  // Otherwise walk to the resource the purse needs most.
  let target = null;
  let best = Infinity;
  const needWood = world.inv.wood < 8;
  const needStone = world.inv.stone < 3;
  const needBerry = world.inv.berry < 3;
  const needFibre = world.inv.fibre < 4;
  for (const r of world.resources) {
    const want = (r.kind === 'tree' && needWood) || (r.kind === 'rock' && needStone)
      || (r.kind === 'bush' && needBerry) || (r.kind === 'tuft' && needFibre);
    if (!want) continue;
    const d = dist(p.x, p.y, r.x, r.y);
    if (d < best) { best = d; target = r; }
  }
  if (!target && world.resources.length > 0) {
    for (const r of world.resources) {
      const d = dist(p.x, p.y, r.x, r.y);
      if (d < best) { best = d; target = r; }
    }
  }
  if (!target) return;
  const dx = target.x - p.x;
  const dy = target.y - p.y;
  if (dx < -8) input.keys.add('a');
  if (dx > 8) input.keys.add('d');
  if (dy < -8) input.keys.add('w');
  if (dy > 8) input.keys.add('s');
}

function playForward(world, seconds, cam) {
  const input = fakeInput();
  const steps = Math.floor(seconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    if (world.screen !== SCREEN_PLAY) break;
    autopilot(world, input);
    // Keep the camera on the player so mouse aim stays sane.
    cam.x = clamp(world.player.x - 640, 0, 2600 - 1280);
    cam.y = clamp(world.player.y - 360, 0, 1800 - 720);
    stepWorld(world, STEP, input, cam);
    input.pressed.clear();
  }
}

// Put a lit campfire and a shelter right beside the player, with a wolf
// closing in — the arrangement the cover needs, built from real entities.
function stageCamp(world) {
  const p = world.player;
  const fire = world.structures.find((s) => s.kind === 'campfire');
  if (fire) {
    fire.x = p.x + 110;
    fire.y = p.y + 46;
    fire.lit = true;
    fire.fuel = CAMPFIRE_FUEL_MAX;
  }
  const shelter = world.structures.find((s) => s.kind === 'shelter');
  if (shelter) {
    shelter.x = p.x - 150;
    shelter.y = p.y - 90;
  }
  // One ash-wolf in plain sight, closing in from the dark — close enough
  // to sit inside the campfire's light, so it reads even at dusk.
  if (world.wolves.length === 0) {
    world.wolves.push({ x: p.x + 175, y: p.y - 110, hp: 60, biteAt: 0, flee: false, dead: false, phase: 1.2, growled: true });
  }
  // A berry bush and a pine within gathering reach, to show the gather.
  if (!nearestResource(world, 420)) return;
  const bush = world.resources.find((r) => r.kind === 'bush');
  if (bush) { bush.x = p.x - 190; bush.y = p.y + 110; }
  const tree = world.resources.find((r) => r.kind === 'tree');
  if (tree) { tree.x = p.x + 190; tree.y = p.y + 130; }
  p.face = Math.atan2(-130, 260);
}

/**
 * Set `world` to the named scene and return the screen to draw over it.
 * Scenes: action (cover), day, night, shelter. Any other name is the title.
 */
export function stageShot(name, world, cam) {
  resetWorld(world);
  world.screen = SCREEN_PLAY;
  if (name === 'day') {
    world.seed = 3;
    resetWorld(world);
    world.screen = SCREEN_PLAY;
    world.time = 0.22;
    playForward(world, 26, cam);
    return { screen: SCREEN_PLAY };
  }
  if (name === 'night') {
    world.seed = 11;
    resetWorld(world);
    world.screen = SCREEN_PLAY;
    world.time = 0.2;
    playForward(world, 34, cam);
    world.time = 0.78; // deep night, torch lit, wolves out
    world.player.torch = true;
    if (world.wolves.length === 0) {
      world.wolves.push({ x: world.player.x + 190, y: world.player.y - 90, hp: 60, biteAt: 0, flee: false, dead: false, phase: 0.5, growled: true });
      world.wolves.push({ x: world.player.x - 230, y: world.player.y + 120, hp: 60, biteAt: 0, flee: false, dead: false, phase: 2.1, growled: true });
    }
    stageCamp(world); // pull the campfire and shelter into frame
    playForward(world, 1.2, cam);
    return { screen: SCREEN_PLAY };
  }
  if (name === 'shelter') {
    world.seed = 5;
    resetWorld(world);
    world.screen = SCREEN_PLAY;
    world.time = 0.14;
    playForward(world, 55, cam);
    world.day = 3;
    world.time = 0.16;
    stageCamp(world);
    playForward(world, 1.0, cam);
    return { screen: SCREEN_PLAY };
  }
  // Default: the cover — dusk on day 2, fire lit, shelter raised, a wolf
  // closing in, the purse full, the keeper mid-gather.
  world.seed = 7;
  resetWorld(world);
  world.screen = SCREEN_PLAY;
  world.time = 0.1;
  playForward(world, 46, cam);
  world.day = 2;
  world.time = 0.60; // dusk: long light, wolves waking
  world.inv.wood = Math.max(world.inv.wood, 6);
  world.inv.stone = Math.max(world.inv.stone, 4);
  world.inv.berry = Math.max(world.inv.berry, 5);
  world.inv.fibre = Math.max(world.inv.fibre, 3);
  // The autopilot normally raises both structures during the play-forward;
  // if the purse ran short, raise them here for the price, as the player
  // would have, so the cover shows the built vale.
  const p = world.player;
  if (!world.structures.some((s) => s.kind === 'campfire') && world.inv.wood >= 5 && world.inv.stone >= 3) {
    world.inv.wood -= 5;
    world.inv.stone -= 3;
    world.structures.push({ kind: 'campfire', x: p.x + 110, y: p.y + 46, fuel: CAMPFIRE_FUEL_MAX, lit: true, born: world.elapsed });
    world.stats.built += 1;
  }
  if (!world.structures.some((s) => s.kind === 'shelter') && world.inv.wood >= 8 && world.inv.fibre >= 4) {
    world.inv.wood -= 8;
    world.inv.fibre -= 4;
    world.structures.push({ kind: 'shelter', x: p.x - 150, y: p.y - 90, fuel: 0, lit: false, born: world.elapsed });
    world.stats.built += 1;
  }
  stageCamp(world);
  playForward(world, 1.5, cam);
  return { screen: SCREEN_PLAY };
}

export function makeShotWorld(seed) {
  const world = createWorld(seed);
  world.screen = SCREEN_PLAY;
  return world;
}
