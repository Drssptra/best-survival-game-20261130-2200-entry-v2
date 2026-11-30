// Emberfall Vale — configuration: every tuning number lives here so the
// world, the renderer and the screenshot scenes all agree on one set of rules.
export const VIEW_W = 1280;
export const VIEW_H = 720;
export const WORLD_W = 2600;
export const WORLD_H = 1800;

// One full day lasts this long in real seconds; the sun rises at t = 0.
export const DAY_LENGTH = 90;
export const DUSK_START = 0.55;
export const NIGHT_START = 0.64;
export const NIGHT_END = 0.95;
export const WIN_DAY = 4; // survive until dawn of day 4

export const PLAYER = {
  speed: 205,
  radius: 15,
  maxHp: 100,
  maxHunger: 100,
  gatherRange: 78,
  swingRange: 74,
  swingArc: 1.9,
};

// Hunger falls from full to empty in this many seconds of play.
export const HUNGER_DRAIN_SECONDS = 200;
export const STARVE_DPS = 2.5;
export const BERRY_HUNGER = 24;
export const BERRY_HEAL = 5;

export const COSTS = {
  campfire: { wood: 5, stone: 3 },
  shelter: { wood: 8, fibre: 4 },
  torch: { wood: 2, fibre: 1 },
};
export const CAMPFIRE_FUEL_MAX = 150;
export const CAMPFIRE_REFUEL = 45; // seconds of burn per wood fed in
export const CAMPFIRE_LIGHT = 250;
export const CAMPFIRE_HEAL_RADIUS = 150;
export const CAMPFIRE_HEAL = 1.6;
export const CAMPFIRE_WOLF_RADIUS = 175;
export const SHELTER_HEAL_RADIUS = 120;
export const SHELTER_HEAL = 3.2;
export const TORCH_LIGHT = 170;
export const TORCH_WOLF_RADIUS = 70;

export const WOLF = {
  hp: 60,
  speed: 132,
  nightSpeed: 158,
  biteRange: 30,
  biteDamage: 10,
  biteCooldown: 1.1,
  fleeHp: 22,
  swingDamage: 34,
};

// What each resource node yields per gather and how many gathers it survives.
export const NODE = {
  tree: { yield: { wood: 3 }, hits: 3, label: 'Pine', verb: 'Chop' },
  rock: { yield: { stone: 2 }, hits: 3, label: 'Stone', verb: 'Mine' },
  bush: { yield: { berry: 3 }, hits: 2, label: 'Berry bush', verb: 'Pick' },
  tuft: { yield: { fibre: 2 }, hits: 2, label: 'Fibre grass', verb: 'Cut' },
};
export const GATHER_SECONDS = 0.55;

export const WORLD_SEED_DEFAULT = 20261130;
