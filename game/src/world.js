// Emberfall Vale — the world: terrain, resources, structures, ash-wolves,
// hunger, health, and the day/night cycle. No drawing here; render.js reads
// this state. The step is deterministic for a fixed seed and input stream.
import {
  CAMPFIRE_FUEL_MAX, CAMPFIRE_HEAL, CAMPFIRE_HEAL_RADIUS, CAMPFIRE_LIGHT,
  CAMPFIRE_REFUEL, CAMPFIRE_WOLF_RADIUS, COSTS, DAY_LENGTH, DUSK_START,
  GATHER_SECONDS, HUNGER_DRAIN_SECONDS, BERRY_HEAL, BERRY_HUNGER, NIGHT_END,
  NIGHT_START, NODE, PLAYER, SHELTER_HEAL, SHELTER_HEAL_RADIUS, STARVE_DPS,
  TORCH_LIGHT, TORCH_WOLF_RADIUS, WIN_DAY, WOLF, WORLD_H, WORLD_W,
  WORLD_SEED_DEFAULT,
} from './config.js';
import { angleTo, clamp, dist, makeRng, range } from './random.js';
import { moveVector } from './input.js';
import { sfx } from './audio.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_OVER = 'over';
export const SCREEN_WIN = 'win';

function scatter(rng, count, margin, avoid) {
  const pts = [];
  let guard = 0;
  while (pts.length < count && guard < count * 40) {
    guard += 1;
    const x = range(rng, margin, WORLD_W - margin);
    const y = range(rng, margin, WORLD_H - margin);
    if (avoid && dist(x, y, avoid.x, avoid.y) < 260) continue;
    if (pts.some((p) => dist(x, y, p.x, p.y) < 90)) continue;
    pts.push({ x, y });
  }
  return pts;
}

export function createWorld(seed) {
  const rng = makeRng(seed ?? WORLD_SEED_DEFAULT);
  const cx = WORLD_W / 2;
  const cy = WORLD_H / 2;
  const world = {
    seed: seed ?? WORLD_SEED_DEFAULT,
    rng,
    day: 1,
    time: 0.12, // mid-morning of day 1
    elapsed: 0,
    screen: SCREEN_TITLE,
    player: {
      x: cx, y: cy, hp: PLAYER.maxHp, hunger: PLAYER.maxHunger,
      face: -Math.PI / 2, moving: false, swing: 0, swingAngle: 0,
      gather: 0, gatherTarget: null, torch: false, speedMul: 1,
    },
    inv: { wood: 0, stone: 0, berry: 2, fibre: 0 },
    resources: [],
    structures: [],
    wolves: [],
    particles: [],
    floaters: [],
    messages: [],
    stats: { gathered: 0, built: 0, eaten: 0, drivenOff: 0, nights: 0 },
    wolfTimer: 4,
    nightCounted: false,
    dawnChime: false,
    shake: 0,
  };
  // A pond in the north-west, a clearing where the keeper wakes.
  world.pond = { x: 430, y: 380, r: 170 };
  world.flowers = scatter(rng, 90, 60).map((p) => ({ ...p, hue: rng() }));
  for (const p of scatter(rng, 46, 80, { x: cx, y: cy })) {
    world.resources.push({ kind: 'tree', x: p.x, y: p.y, hits: NODE.tree.hits, sway: rng() * 6.28, size: range(rng, 0.9, 1.25) });
  }
  for (const p of scatter(rng, 26, 80, { x: cx, y: cy })) {
    world.resources.push({ kind: 'rock', x: p.x, y: p.y, hits: NODE.rock.hits, size: range(rng, 0.85, 1.3) });
  }
  for (const p of scatter(rng, 24, 80, { x: cx, y: cy })) {
    world.resources.push({ kind: 'bush', x: p.x, y: p.y, hits: NODE.bush.hits, size: range(rng, 0.9, 1.2) });
  }
  for (const p of scatter(rng, 30, 80, { x: cx, y: cy })) {
    world.resources.push({ kind: 'tuft', x: p.x, y: p.y, hits: NODE.tuft.hits, size: range(rng, 0.9, 1.3) });
  }
  say(world, 'Day 1 — gather wood, stone, berries and fibre before dark.');
  say(world, 'Ash-wolves prowl at night. A campfire keeps them back.');
  return world;
}

export function resetWorld(world) {
  const fresh = createWorld(world.seed);
  Object.keys(world).forEach((k) => delete world[k]);
  Object.assign(world, fresh);
}

// 1 = full daylight, 0 = deep night. Smooth dawn/dusk ramps.
export function daylight(world) {
  const t = world.time;
  if (t < 0.04) return 0.25 + (t / 0.04) * 0.75; // dawn
  if (t < DUSK_START) return 1;
  if (t < NIGHT_START) return 1 - ((t - DUSK_START) / (NIGHT_START - DUSK_START)) * 0.85;
  if (t < NIGHT_END) return 0.15;
  return 0.15 + ((t - NIGHT_END) / (1 - NIGHT_END)) * 0.1; // pre-dawn glow
}

export function isNight(world) {
  return world.time >= NIGHT_START && world.time < NIGHT_END;
}

export function isDusk(world) {
  return world.time >= DUSK_START && world.time < NIGHT_START;
}

export function say(world, text) {
  world.messages.push({ text, at: world.elapsed });
  if (world.messages.length > 4) world.messages.shift();
}

export function addFloater(world, x, y, text, color) {
  world.floaters.push({ x, y, text, color: color || '#ffe9a8', life: 1.4 });
}

function burst(world, x, y, n, color, speed) {
  for (let i = 0; i < n; i += 1) {
    const a = world.rng() * Math.PI * 2;
    const v = (speed || 60) * (0.4 + world.rng() * 0.8);
    world.particles.push({
      x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 20,
      life: 0.5 + world.rng() * 0.5, max: 1, color, size: 2 + world.rng() * 3,
    });
  }
}

export function nearestResource(world, rangeLimit) {
  const p = world.player;
  let best = null;
  let bestD = rangeLimit;
  for (const r of world.resources) {
    const d = dist(p.x, p.y, r.x, r.y);
    if (d < bestD) { best = r; bestD = d; }
  }
  return best ? { node: best, d: bestD } : null;
}

export function nearestStructure(world, kind, rangeLimit) {
  const p = world.player;
  let best = null;
  let bestD = rangeLimit;
  for (const s of world.structures) {
    if (kind && s.kind !== kind) continue;
    const d = dist(p.x, p.y, s.x, s.y);
    if (d < bestD) { best = s; bestD = d; }
  }
  return best ? { struct: best, d: bestD } : null;
}

export function canAfford(world, cost) {
  return Object.entries(cost).every(([k, v]) => world.inv[k] >= v);
}

export function payCost(world, cost) {
  for (const [k, v] of Object.entries(cost)) world.inv[k] -= v;
}

function buildAt(world, kind, x, y) {
  const cost = COSTS[kind];
  if (!canAfford(world, cost)) {
    say(world, `Need ${Object.entries(cost).map(([k, v]) => `${v} ${k}`).join(' + ')} for a ${kind}.`);
    sfx.denied();
    return false;
  }
  payCost(world, cost);
  const struct = { kind, x, y, fuel: kind === 'campfire' ? CAMPFIRE_FUEL_MAX : 0, lit: kind === 'campfire', born: world.elapsed };
  world.structures.push(struct);
  world.stats.built += 1;
  burst(world, x, y, 14, '#ffcf7a', 70);
  addFloater(world, x, y - 30, kind === 'campfire' ? 'Campfire built!' : kind === 'shelter' ? 'Shelter built!' : 'Torch lit!', '#ffd98a');
  say(world, kind === 'campfire' ? 'Campfire lit — its light holds the wolves back.' : kind === 'shelter' ? 'Shelter raised — press E beside it at night to sleep till dawn.' : 'Torch lit — carry its light into the dark.');
  sfx.build();
  if (kind === 'campfire') sfx.fire();
  return true;
}

function eatBerry(world) {
  const p = world.player;
  if (world.inv.berry <= 0) { say(world, 'No berries — pick some from a berry bush.'); sfx.denied(); return; }
  if (p.hunger >= PLAYER.maxHunger && p.hp >= PLAYER.maxHp) { say(world, 'Already full and hale.'); return; }
  world.inv.berry -= 1;
  p.hunger = clamp(p.hunger + BERRY_HUNGER, 0, PLAYER.maxHunger);
  p.hp = clamp(p.hp + BERRY_HEAL, 0, PLAYER.maxHp);
  world.stats.eaten += 1;
  addFloater(world, p.x, p.y - 34, `+${BERRY_HUNGER} hunger`, '#ff9d9d');
  burst(world, p.x, p.y - 10, 6, '#ff6b6b', 40);
  sfx.eat();
}

function swingAxe(world, wx, wy) {
  const p = world.player;
  if (p.swing > 0) return;
  p.swing = 0.32;
  p.swingAngle = angleTo(p.x, p.y, wx, wy);
  p.face = p.swingAngle;
  sfx.swing();
  let hitAny = false;
  for (const w of world.wolves) {
    const d = dist(p.x, p.y, w.x, w.y);
    if (d > PLAYER.swingRange + 14) continue;
    const a = angleTo(p.x, p.y, w.x, w.y);
    let diff = Math.abs(a - p.swingAngle);
    if (diff > Math.PI) diff = Math.PI * 2 - diff;
    if (diff > PLAYER.swingArc) continue;
    w.hp -= WOLF.swingDamage;
    w.flee = true;
    w.x += Math.cos(a) * 26;
    w.y += Math.sin(a) * 26;
    burst(world, w.x, w.y, 10, '#ff5d5d', 90);
    addFloater(world, w.x, w.y - 24, `-${WOLF.swingDamage}`, '#ff8a8a');
    hitAny = true;
    if (w.hp <= 0) {
      w.dead = true;
      world.stats.drivenOff += 1;
      say(world, 'An ash-wolf falls — the vale is quieter for it.');
      sfx.wolfDie();
    }
  }
  if (!hitAny) {
    // A whiff still stirs the air; nothing to hit out here.
  }
}

function spawnWolf(world) {
  const p = world.player;
  const a = world.rng() * Math.PI * 2;
  const r = 620 + world.rng() * 200;
  const x = clamp(p.x + Math.cos(a) * r, 60, WORLD_W - 60);
  const y = clamp(p.y + Math.sin(a) * r, 60, WORLD_H - 60);
  world.wolves.push({
    x, y, hp: WOLF.hp, biteAt: 0, flee: false, dead: false,
    phase: world.rng() * 6.28, growled: false,
  });
  say(world, 'Something howls in the dark — an ash-wolf is near.');
  sfx.wolf();
}

function stepWolves(world, dt) {
  const p = world.player;
  const night = isNight(world);
  if (night) {
    world.wolfTimer -= dt;
    const want = Math.min(1 + world.day, 4);
    const alive = world.wolves.filter((w) => !w.dead).length;
    if (world.wolfTimer <= 0 && alive < want) {
      spawnWolf(world);
      world.wolfTimer = 9 + world.rng() * 7;
    }
  }
  const fires = world.structures.filter((s) => s.kind === 'campfire' && s.lit);
  for (const w of world.wolves) {
    if (w.dead) continue;
    w.phase += dt * 6;
    const d = dist(w.x, w.y, p.x, p.y);
    let speed = (night ? WOLF.nightSpeed : WOLF.speed) * (w.flee ? 1.5 : 1);
    let tx = p.x;
    let ty = p.y;
    if (w.flee || w.hp <= WOLF.fleeHp) {
      w.flee = true;
      tx = w.x + (w.x - p.x);
      ty = w.y + (w.y - p.y);
      speed = WOLF.speed * 1.6;
    } else {
      // A lit campfire is a wall the wolves will not cross.
      for (const f of fires) {
        if (dist(p.x, p.y, f.x, f.y) < CAMPFIRE_WOLF_RADIUS && dist(w.x, w.y, f.x, f.y) < CAMPFIRE_WOLF_RADIUS + 30) {
          const a = angleTo(f.x, f.y, w.x, w.y);
          tx = f.x + Math.cos(a) * (CAMPFIRE_WOLF_RADIUS + 26);
          ty = f.y + Math.sin(a) * (CAMPFIRE_WOLF_RADIUS + 26);
        }
      }
      if (p.torch && d < TORCH_WOLF_RADIUS + 40) {
        const a = angleTo(p.x, p.y, w.x, w.y);
        tx = p.x + Math.cos(a) * (TORCH_WOLF_RADIUS + 30);
        ty = p.y + Math.sin(a) * (TORCH_WOLF_RADIUS + 30);
      }
    }
    const a = angleTo(w.x, w.y, tx, ty);
    const step = Math.min(d === 0 ? 0 : speed * dt, dist(w.x, w.y, tx, ty));
    // Wolves circle a little instead of beelining, so the player sees them coming.
    const wobble = w.flee ? 0 : Math.sin(w.phase) * 0.35;
    w.x += Math.cos(a + wobble) * step;
    w.y += Math.sin(a + wobble) * step;
    w.x = clamp(w.x, 30, WORLD_W - 30);
    w.y = clamp(w.y, 30, WORLD_H - 30);
    if (!w.flee && d < WOLF.biteRange && world.elapsed >= w.biteAt) {
      w.biteAt = world.elapsed + WOLF.biteCooldown;
      p.hp -= WOLF.biteDamage;
      world.shake = 0.35;
      burst(world, p.x, p.y, 8, '#ff5d5d', 80);
      addFloater(world, p.x, p.y - 34, `-${WOLF.biteDamage} HP`, '#ff6b6b');
      say(world, 'An ash-wolf bites you! Drive it off with your axe (click).');
      sfx.hurt();
      if (p.hp <= 0) {
        p.hp = 0;
        world.screen = SCREEN_OVER;
        sfx.lose();
      }
    }
    if (w.flee && (w.x <= 40 || w.x >= WORLD_W - 40 || w.y <= 40 || w.y >= WORLD_H - 40)) w.dead = true;
  }
  world.wolves = world.wolves.filter((w) => !w.dead);
}

// One simulation step. `input` is the shared input object (keys/pressed/mouse)
// and `cam` is the camera {x, y} in world coordinates, for mouse aiming.
export function stepWorld(world, dt, input, cam) {
  if (world.screen !== SCREEN_PLAY) return;
  const p = world.player;
  world.elapsed += dt;
  if (world.shake > 0) world.shake = Math.max(0, world.shake - dt);

  // --- clock: day rolls over at dawn; dawn of day 4 is the win ---
  const before = world.time;
  world.time += dt / DAY_LENGTH;
  if (world.time >= 1) {
    world.time -= 1;
    world.day += 1;
    if (world.day >= WIN_DAY) {
      world.screen = SCREEN_WIN;
      sfx.win();
      say(world, 'Dawn of day 4 — you survived Emberfall Vale!');
      return;
    }
    say(world, `Day ${world.day} dawns. ${WIN_DAY - world.day} night${WIN_DAY - world.day === 1 ? '' : 's'} left to survive.`);
    sfx.dawn();
  }
  if (isNight(world) && !world.nightCounted) {
    world.nightCounted = true;
    world.stats.nights += 1;
    say(world, `Night ${world.day} falls — stay near firelight.`);
  }
  if (!isNight(world)) world.nightCounted = false;
  if (before < NIGHT_START && world.time >= NIGHT_START) say(world, 'Darkness comes. The ash-wolves are waking.');

  // --- hunger and health ---
  p.hunger = clamp(p.hunger - (100 * dt) / HUNGER_DRAIN_SECONDS, 0, PLAYER.maxHunger);
  if (p.hunger <= 0) {
    p.hp -= STARVE_DPS * dt;
    if (p.hp <= 0) {
      p.hp = 0;
      world.screen = SCREEN_OVER;
      sfx.lose();
      return;
    }
  }
  let heal = 0;
  for (const s of world.structures) {
    if (s.kind === 'campfire' && s.lit && dist(p.x, p.y, s.x, s.y) < CAMPFIRE_HEAL_RADIUS) heal += CAMPFIRE_HEAL;
    if (s.kind === 'shelter' && dist(p.x, p.y, s.x, s.y) < SHELTER_HEAL_RADIUS) heal += SHELTER_HEAL;
  }
  if (heal > 0) p.hp = clamp(p.hp + heal * dt, 0, PLAYER.maxHp);

  // --- campfire fuel ---
  for (const s of world.structures) {
    if (s.kind === 'campfire' && s.lit) {
      s.fuel -= dt;
      if (s.fuel <= 0) {
        s.lit = false;
        say(world, 'Your campfire has burned out — feed it wood (E) to relight it.');
      }
    }
  }

  // --- movement ---
  const mv = moveVector(input);
  p.moving = mv.x !== 0 || mv.y !== 0;
  if (p.moving) {
    p.face = Math.atan2(mv.y, mv.x);
    p.x = clamp(p.x + mv.x * PLAYER.speed * p.speedMul * dt, 24, WORLD_W - 24);
    p.y = clamp(p.y + mv.y * PLAYER.speed * p.speedMul * dt, 24, WORLD_H - 24);
  }
  if (p.swing > 0) p.swing = Math.max(0, p.swing - dt);

  // --- mouse: axe swing toward the cursor ---
  if (input.clicked) {
    input.clicked = false;
    const wx = (cam ? cam.x : 0) + input.mouseX;
    const wy = (cam ? cam.y : 0) + input.mouseY;
    swingAxe(world, wx, wy);
  }

  // --- gather: hold E near a node; a short channel, then the yield ---
  const near = nearestResource(world, PLAYER.gatherRange);
  const wantGather = input.keys.has('e');
  if (wantGather && near) {
    p.gatherTarget = near.node;
    p.gather += dt;
    if (world.rng() < dt * 8) burst(world, near.node.x, near.node.y - 8, 1, '#d8c49a', 40);
    if (p.gather >= GATHER_SECONDS) {
      p.gather = 0;
      const node = near.node;
      const def = NODE[node.kind];
      for (const [k, v] of Object.entries(def.yield)) {
        world.inv[k] += v;
        addFloater(world, node.x, node.y - 30, `+${v} ${k}`, '#ffe9a8');
      }
      world.stats.gathered += 1;
      node.hits -= 1;
      burst(world, node.x, node.y, 8, node.kind === 'tree' ? '#7fae5a' : node.kind === 'rock' ? '#b9b9c4' : node.kind === 'bush' ? '#e25a5a' : '#e8d27a', 60);
      sfx.chop();
      if (node.hits <= 0) {
        world.resources = world.resources.filter((r) => r !== node);
        say(world, `The ${def.label.toLowerCase()} is spent — the vale regrows slowly.`);
      }
    }
  } else {
    p.gather = 0;
    p.gatherTarget = null;
  }

  // --- one-press keys: eat, build, refuel / sleep ---
  if (input.pressed.has('q')) eatBerry(world);
  const px = p.x + Math.cos(p.face) * 52;
  const py = p.y + Math.sin(p.face) * 52;
  if (input.pressed.has('1')) buildAt(world, 'campfire', px, py);
  if (input.pressed.has('2')) buildAt(world, 'shelter', px, py);
  if (input.pressed.has('3')) {
    if (p.torch) { say(world, 'Your torch is already lit.'); }
    else if (!canAfford(world, COSTS.torch)) {
      say(world, `Need ${Object.entries(COSTS.torch).map(([k, v]) => `${v} ${k}`).join(' + ')} for a torch.`);
      sfx.denied();
    } else {
      payCost(world, COSTS.torch);
      p.torch = true;
      world.stats.built += 1;
      addFloater(world, p.x, p.y - 34, 'Torch lit!', '#ffd98a');
      say(world, 'Torch lit — carry its light into the dark.');
      sfx.build();
    }
  }
  if (input.pressed.has('e')) {
    // E near a spent campfire refuels it; E near a shelter at night sleeps.
    const fire = nearestStructure(world, 'campfire', 90);
    const shelter = nearestStructure(world, 'shelter', 90);
    if (fire && !fire.struct.lit && world.inv.wood >= 1) {
      world.inv.wood -= 1;
      fire.struct.fuel = CAMPFIRE_REFUEL;
      fire.struct.lit = true;
      say(world, 'You feed the fire — it catches again.');
      sfx.fire();
    } else if (shelter && isNight(world)) {
      world.time = 0.02;
      world.day += 1;
      p.hp = clamp(p.hp + 25, 0, PLAYER.maxHp);
      p.hunger = clamp(p.hunger - 15, 0, PLAYER.maxHunger);
      if (world.day >= WIN_DAY) {
        world.screen = SCREEN_WIN;
        sfx.win();
        return;
      }
      say(world, `You sleep through the night. Day ${world.day} dawns.`);
      sfx.dawn();
    }
  }
  input.pressed.clear();

  // --- wolves ---
  stepWolves(world, dt);

  // --- ambience particles: embers, fireflies, drifting leaves ---
  for (const s of world.structures) {
    if (s.kind === 'campfire' && s.lit && world.rng() < dt * 22) {
      world.particles.push({
        x: s.x + (world.rng() - 0.5) * 22, y: s.y - 6,
        vx: (world.rng() - 0.5) * 12, vy: -34 - world.rng() * 30,
        life: 0.9 + world.rng() * 0.7, max: 1.6,
        color: world.rng() < 0.5 ? '#ffb347' : '#ff7a2f', size: 2 + world.rng() * 2.5,
      });
    }
  }
  if (isNight(world) && world.rng() < dt * 3) {
    world.particles.push({
      x: p.x + (world.rng() - 0.5) * 900, y: p.y + (world.rng() - 0.5) * 560,
      vx: (world.rng() - 0.5) * 14, vy: -6 - world.rng() * 8,
      life: 2.5, max: 2.5, color: '#cfe89a', size: 2,
    });
  }
  for (const pt of world.particles) {
    pt.x += pt.vx * dt;
    pt.y += pt.vy * dt;
    pt.life -= dt;
  }
  world.particles = world.particles.filter((pt) => pt.life > 0);
  for (const f of world.floaters) {
    f.y -= 26 * dt;
    f.life -= dt;
  }
  world.floaters = world.floaters.filter((f) => f.life > 0);
}
