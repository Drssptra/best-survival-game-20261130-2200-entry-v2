// Emberfall Vale — all drawing: the vale, its creatures and structures, the
// day/night lighting, and the HUD. Reads world state only; never mutates it.
import {
  CAMPFIRE_LIGHT, DAY_LENGTH, DUSK_START, NIGHT_START, NODE, PLAYER,
  SHELTER_HEAL_RADIUS, TORCH_LIGHT, VIEW_H, VIEW_W, WIN_DAY, WORLD_H, WORLD_W,
} from './config.js';
import { clamp, dist, makeRng } from './random.js';
import { daylight, isDusk, isNight, nearestResource, nearestStructure } from './world.js';

let darkCanvas = null;
let darkCtx = null;

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function bar(ctx, x, y, w, h, frac, fill, label, text) {
  ctx.fillStyle = 'rgba(10,14,10,0.72)';
  rr(ctx, x - 2, y - 2, w + 4, h + 4, 5);
  ctx.fill();
  ctx.fillStyle = '#2c2f26';
  rr(ctx, x, y, w, h, 4);
  ctx.fill();
  ctx.fillStyle = fill;
  if (frac > 0) {
    rr(ctx, x, y, Math.max(6, w * clamp(frac, 0, 1)), h, 4);
    ctx.fill();
  }
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 12px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, x + 6, y + h / 2 + 0.5);
  ctx.textAlign = 'right';
  ctx.fillText(text, x + w - 6, y + h / 2 + 0.5);
}

// Deterministic ground decoration, built once per world seed.
function decor(world) {
  if (world._decor && world._decorSeed === world.seed) return world._decor;
  const rng = makeRng(world.seed * 7 + 13);
  const patches = [];
  for (let i = 0; i < 260; i += 1) {
    patches.push({
      x: rng() * WORLD_W, y: rng() * WORLD_H,
      r: 14 + rng() * 46, shade: rng(),
    });
  }
  const blades = [];
  for (let i = 0; i < 420; i += 1) {
    blades.push({ x: rng() * WORLD_W, y: rng() * WORLD_H, h: 5 + rng() * 7, lean: (rng() - 0.5) * 6 });
  }
  world._decor = { patches, blades };
  world._decorSeed = world.seed;
  return world._decor;
}

function drawGround(ctx, world, cam) {
  const d = decor(world);
  ctx.fillStyle = '#4a7a3d';
  ctx.fillRect(cam.x - 20, cam.y - 20, VIEW_W + 40, VIEW_H + 40);
  // Mown clearing where the keeper wakes.
  ctx.fillStyle = '#5d8a48';
  ctx.beginPath();
  ctx.ellipse(WORLD_W / 2, WORLD_H / 2, 260, 200, 0, 0, Math.PI * 2);
  ctx.fill();
  for (const p of d.patches) {
    if (p.x < cam.x - 60 || p.x > cam.x + VIEW_W + 60 || p.y < cam.y - 60 || p.y > cam.y + VIEW_H + 60) continue;
    ctx.fillStyle = p.shade < 0.5 ? 'rgba(38,90,40,0.35)' : 'rgba(140,180,90,0.25)';
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, p.r, p.r * 0.6, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // The pond, north-west.
  const pond = world.pond;
  ctx.fillStyle = '#3f7d9e';
  ctx.beginPath();
  ctx.ellipse(pond.x, pond.y, pond.r, pond.r * 0.62, -0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#5aa3c4';
  ctx.beginPath();
  ctx.ellipse(pond.x - 20, pond.y - 12, pond.r * 0.62, pond.r * 0.34, -0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 3; i += 1) {
    ctx.beginPath();
    ctx.ellipse(pond.x - 30 + i * 40, pond.y + 10 + i * 14, 26 - i * 5, 6, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  for (const f of world.flowers) {
    if (f.x < cam.x - 20 || f.x > cam.x + VIEW_W + 20 || f.y < cam.y - 20 || f.y > cam.y + VIEW_H + 20) continue;
    ctx.fillStyle = ['#e8e06a', '#e89ac0', '#f2f2f2', '#c99ae8'][Math.floor(f.hue * 4) % 4];
    ctx.beginPath();
    ctx.arc(f.x, f.y, 3, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = 'rgba(30,70,28,0.6)';
  ctx.lineWidth = 1.4;
  for (const b of d.blades) {
    if (b.x < cam.x - 20 || b.x > cam.x + VIEW_W + 20 || b.y < cam.y - 20 || b.y > cam.y + VIEW_H + 20) continue;
    ctx.beginPath();
    ctx.moveTo(b.x, b.y);
    ctx.lineTo(b.x + b.lean, b.y - b.h);
    ctx.stroke();
  }
}

function drawTree(ctx, r, t) {
  const s = r.size;
  const sway = Math.sin(t * 1.2 + r.sway) * 2 * s;
  ctx.fillStyle = '#5d4126';
  ctx.fillRect(r.x - 3 * s, r.y - 6 * s, 6 * s, 16 * s);
  const greens = ['#2e5d33', '#37703c', '#2a5230'];
  for (let i = 0; i < 3; i += 1) {
    ctx.fillStyle = greens[i];
    const w = (34 - i * 9) * s;
    const y = r.y - (8 + i * 16) * s;
    ctx.beginPath();
    ctx.moveTo(r.x - w / 2 + sway * (i * 0.4), y);
    ctx.lineTo(r.x + sway * (i * 0.4), y - 26 * s);
    ctx.lineTo(r.x + w / 2 + sway * (i * 0.4), y);
    ctx.closePath();
    ctx.fill();
  }
  if (r.hits < 3) {
    ctx.strokeStyle = '#ffe9a8';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(r.x - 8, r.y - 26 * s);
    ctx.lineTo(r.x + 8, r.y - 26 * s);
    ctx.stroke();
  }
}

function drawRock(ctx, r) {
  const s = r.size;
  ctx.fillStyle = '#8d8d99';
  ctx.beginPath();
  ctx.moveTo(r.x - 18 * s, r.y + 6 * s);
  ctx.lineTo(r.x - 12 * s, r.y - 14 * s);
  ctx.lineTo(r.x + 4 * s, r.y - 18 * s);
  ctx.lineTo(r.x + 18 * s, r.y - 4 * s);
  ctx.lineTo(r.x + 12 * s, r.y + 8 * s);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#a9a9b5';
  ctx.beginPath();
  ctx.moveTo(r.x - 10 * s, r.y - 12 * s);
  ctx.lineTo(r.x + 2 * s, r.y - 16 * s);
  ctx.lineTo(r.x + 10 * s, r.y - 6 * s);
  ctx.lineTo(r.x - 4 * s, r.y - 4 * s);
  ctx.closePath();
  ctx.fill();
}

function drawBush(ctx, r, t) {
  const s = r.size;
  ctx.fillStyle = '#2f6b2e';
  ctx.beginPath();
  ctx.arc(r.x - 10 * s, r.y - 4 * s, 13 * s, 0, Math.PI * 2);
  ctx.arc(r.x + 10 * s, r.y - 4 * s, 13 * s, 0, Math.PI * 2);
  ctx.arc(r.x, r.y - 12 * s, 15 * s, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#e23b3b';
  const n = r.hits === 2 ? 6 : 3;
  for (let i = 0; i < n; i += 1) {
    const a = (i / n) * Math.PI * 2 + t * 0.2;
    ctx.beginPath();
    ctx.arc(r.x + Math.cos(a) * 11 * s, r.y - 8 * s + Math.sin(a) * 6 * s, 3.2 * s, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawTuft(ctx, r, t) {
  const s = r.size;
  ctx.strokeStyle = '#d9c25e';
  ctx.lineWidth = 2.4;
  for (let i = -2; i <= 2; i += 1) {
    const sway = Math.sin(t * 1.6 + i) * 2;
    ctx.beginPath();
    ctx.moveTo(r.x + i * 5 * s, r.y);
    ctx.quadraticCurveTo(r.x + i * 6 * s + sway, r.y - 12 * s, r.x + i * 9 * s + sway * 2, r.y - 20 * s);
    ctx.stroke();
  }
}

function drawCampfire(ctx, s, t) {
  ctx.fillStyle = '#8d8d99';
  for (let i = 0; i < 7; i += 1) {
    const a = (i / 7) * Math.PI * 2;
    ctx.beginPath();
    ctx.arc(s.x + Math.cos(a) * 20, s.y + Math.sin(a) * 12, 5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = '#6b4423';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(s.x - 12, s.y + 2);
  ctx.lineTo(s.x + 12, s.y - 2);
  ctx.moveTo(s.x - 12, s.y - 2);
  ctx.lineTo(s.x + 12, s.y + 2);
  ctx.stroke();
  if (s.lit) {
    const flick = Math.sin(t * 9 + s.born) * 3 + Math.sin(t * 23) * 1.5;
    ctx.fillStyle = '#ff7a2f';
    ctx.beginPath();
    ctx.moveTo(s.x - 11, s.y);
    ctx.quadraticCurveTo(s.x - 8, s.y - 26 - flick, s.x + flick * 0.4, s.y - 34 - flick);
    ctx.quadraticCurveTo(s.x + 9, s.y - 24 - flick, s.x + 11, s.y);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ffd23e';
    ctx.beginPath();
    ctx.moveTo(s.x - 6, s.y);
    ctx.quadraticCurveTo(s.x - 4, s.y - 14 - flick * 0.6, s.x, s.y - 20 - flick * 0.6);
    ctx.quadraticCurveTo(s.x + 5, s.y - 12 - flick * 0.6, s.x + 6, s.y);
    ctx.closePath();
    ctx.fill();
  } else {
    ctx.fillStyle = '#3a3a3a';
    ctx.beginPath();
    ctx.arc(s.x, s.y - 4, 4, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawShelter(ctx, s) {
  ctx.fillStyle = '#7a5a33';
  ctx.beginPath();
  ctx.moveTo(s.x - 42, s.y + 10);
  ctx.lineTo(s.x, s.y - 38);
  ctx.lineTo(s.x + 42, s.y + 10);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#c9a06a';
  ctx.beginPath();
  ctx.moveTo(s.x - 34, s.y + 10);
  ctx.lineTo(s.x, s.y - 28);
  ctx.lineTo(s.x + 34, s.y + 10);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#2c2018';
  ctx.beginPath();
  ctx.moveTo(s.x - 12, s.y + 10);
  ctx.lineTo(s.x, s.y - 12);
  ctx.lineTo(s.x + 12, s.y + 10);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#5d4126';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(s.x, s.y - 38);
  ctx.lineTo(s.x, s.y + 10);
  ctx.stroke();
}

function drawPlayer(ctx, world, t) {
  const p = world.player;
  const bob = p.moving ? Math.sin(t * 11) * 2 : Math.sin(t * 2) * 0.8;
  ctx.save();
  ctx.translate(p.x, p.y + bob * 0.4);
  // Shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.beginPath();
  ctx.ellipse(0, 12, 14, 5, 0, 0, Math.PI * 2);
  ctx.fill();
  // Cloak.
  ctx.fillStyle = '#274b4a';
  ctx.beginPath();
  ctx.moveTo(0, -20);
  ctx.quadraticCurveTo(13, -12, 12, 8);
  ctx.quadraticCurveTo(0, 14, -12, 8);
  ctx.quadraticCurveTo(-13, -12, 0, -20);
  ctx.fill();
  ctx.strokeStyle = '#ff9a3d';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-11, 6);
  ctx.quadraticCurveTo(0, 11, 11, 6);
  ctx.stroke();
  // Hood + face.
  ctx.fillStyle = '#1d3a39';
  ctx.beginPath();
  ctx.arc(0, -16, 9, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#f2c98a';
  ctx.beginPath();
  ctx.arc(Math.cos(p.face) * 3, -16 + Math.sin(p.face) * 3, 5.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#1d3a39';
  ctx.beginPath();
  ctx.arc(Math.cos(p.face) * 3, -18 + Math.sin(p.face) * 3, 5.5, Math.PI * 0.9, Math.PI * 2.1);
  ctx.fill();
  // Axe, swung on click.
  const armA = p.swing > 0 ? p.swingAngle : p.face;
  const reach = p.swing > 0 ? 26 + Math.sin((0.32 - p.swing) / 0.32 * Math.PI) * 10 : 20;
  ctx.strokeStyle = '#8a6a42';
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.moveTo(Math.cos(armA) * 8, -4 + Math.sin(armA) * 8);
  ctx.lineTo(Math.cos(armA) * reach, -4 + Math.sin(armA) * reach);
  ctx.stroke();
  ctx.fillStyle = '#c8ccd4';
  ctx.beginPath();
  ctx.arc(Math.cos(armA) * reach, -4 + Math.sin(armA) * reach, 5, 0, Math.PI * 2);
  ctx.fill();
  // Torch flame in the other hand.
  if (p.torch) {
    const ta = p.face + Math.PI * 0.7;
    ctx.fillStyle = '#ffb347';
    ctx.beginPath();
    ctx.arc(Math.cos(ta) * 16, -8 + Math.sin(ta) * 16, 5 + Math.sin(t * 10) * 1.2, 0, Math.PI * 2);
    ctx.fill();
  }
  // Gather progress ring.
  if (p.gather > 0 && p.gatherTarget) {
    ctx.strokeStyle = 'rgba(255,233,168,0.9)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, -26, 10, -Math.PI / 2, -Math.PI / 2 + (p.gather / 0.55) * Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

function drawWolf(ctx, w, t) {
  const moving = true;
  const legSwing = moving ? Math.sin(t * 10 + w.phase) * 5 : 0;
  ctx.save();
  ctx.translate(w.x, w.y);
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.beginPath();
  ctx.ellipse(0, 10, 18, 5, 0, 0, Math.PI * 2);
  ctx.fill();
  const facing = w.flee ? -1 : 1;
  ctx.scale(facing, 1);
  // Tail.
  ctx.strokeStyle = '#6a7080';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(-16, -4);
  ctx.quadraticCurveTo(-26, -10 - Math.sin(t * 3 + w.phase) * 3, -24, -2);
  ctx.stroke();
  // Body.
  ctx.fillStyle = w.flee ? '#7a8090' : '#666c7d';
  ctx.beginPath();
  ctx.ellipse(0, -2, 19, 10, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#4e5364';
  ctx.beginPath();
  ctx.ellipse(-4, -8, 12, 6, 0, 0, Math.PI * 2);
  ctx.fill();
  // Legs.
  ctx.strokeStyle = '#484d5c';
  ctx.lineWidth = 4;
  for (const [lx, ph] of [[-10, 0], [10, Math.PI]]) {
    ctx.beginPath();
    ctx.moveTo(lx, 4);
    ctx.lineTo(lx + Math.sin(t * 10 + w.phase + ph) * 4, 12 + Math.abs(legSwing) * 0.3);
    ctx.stroke();
  }
  // Head + ears + snout.
  ctx.fillStyle = '#666c7d';
  ctx.beginPath();
  ctx.arc(17, -8, 9, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(12, -15);
  ctx.lineTo(15, -23);
  ctx.lineTo(19, -15);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#484d5c';
  ctx.beginPath();
  ctx.ellipse(25, -6, 6, 4, 0, 0, Math.PI * 2);
  ctx.fill();
  // Glowing eyes.
  ctx.fillStyle = '#ff4b2e';
  ctx.beginPath();
  ctx.arc(19, -10, 2.6, 0, Math.PI * 2);
  ctx.fill();
  // Health bar when hurt.
  if (w.hp < 60) {
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillRect(-14, -30, 28, 4);
    ctx.fillStyle = '#ff5d5d';
    ctx.fillRect(-14, -30, 28 * (w.hp / 60), 4);
  }
  ctx.restore();
}

function drawLighting(ctx, world, cam) {
  if (!darkCanvas) {
    darkCanvas = document.createElement('canvas');
    darkCanvas.width = VIEW_W;
    darkCanvas.height = VIEW_H;
    darkCtx = darkCanvas.getContext('2d');
  }
  const light = daylight(world);
  const alpha = clamp(0.82 - light * 0.82, 0, 0.82);
  darkCtx.clearRect(0, 0, VIEW_W, VIEW_H);
  if (alpha > 0.02) {
    const duskTint = isDusk(world) ? 'rgba(30,16,48,' : 'rgba(5,8,28,';
    darkCtx.fillStyle = `${duskTint}${alpha})`;
    darkCtx.fillRect(0, 0, VIEW_W, VIEW_H);
    darkCtx.globalCompositeOperation = 'destination-out';
    const holes = [];
    const p = world.player;
    holes.push({ x: p.x - cam.x, y: p.y - cam.y, r: p.torch ? TORCH_LIGHT : 120 });
    for (const s of world.structures) {
      if (s.kind === 'campfire' && s.lit) holes.push({ x: s.x - cam.x, y: s.y - cam.y, r: CAMPFIRE_LIGHT });
      if (s.kind === 'shelter') holes.push({ x: s.x - cam.x, y: s.y - cam.y, r: 70 });
    }
    for (const h of holes) {
      const g = darkCtx.createRadialGradient(h.x, h.y, 8, h.x, h.y, h.r);
      g.addColorStop(0, 'rgba(0,0,0,0.96)');
      g.addColorStop(0.6, 'rgba(0,0,0,0.55)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      darkCtx.fillStyle = g;
      darkCtx.beginPath();
      darkCtx.arc(h.x, h.y, h.r, 0, Math.PI * 2);
      darkCtx.fill();
    }
    darkCtx.globalCompositeOperation = 'source-over';
    ctx.drawImage(darkCanvas, 0, 0);
  }
  // Warm dusk wash.
  if (isDusk(world)) {
    ctx.fillStyle = 'rgba(255,120,40,0.07)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  }
}

function timeDial(ctx, world, x, y, r) {
  ctx.fillStyle = 'rgba(10,14,10,0.72)';
  ctx.beginPath();
  ctx.arc(x, y, r + 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#3a3f35';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.stroke();
  // Arc of the day: dawn left, noon top, dusk right.
  const a = -Math.PI + world.time * Math.PI;
  const isDaytime = world.time < NIGHT_START;
  const sx = x + Math.cos(a) * r;
  const sy = y + Math.sin(a) * r;
  ctx.fillStyle = isDaytime ? '#ffd23e' : '#e8ecff';
  ctx.beginPath();
  ctx.arc(sx, sy, 8, 0, Math.PI * 2);
  ctx.fill();
  if (!isDaytime) {
    ctx.fillStyle = '#8a93b8';
    ctx.beginPath();
    ctx.arc(sx + 3, sy - 2, 6, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 13px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`DAY ${world.day} / ${WIN_DAY - 1}`, x, y + r + 20);
}

function drawInventory(ctx, world) {
  const slots = [
    { key: 'wood', label: 'Wood', color: '#a4713a' },
    { key: 'stone', label: 'Stone', color: '#9a9aa8' },
    { key: 'berry', label: 'Berry', color: '#e23b3b' },
    { key: 'fibre', label: 'Fibre', color: '#d9c25e' },
    { key: 'torch', label: 'Torch', color: '#ffb347' },
  ];
  const w = 74;
  const h = 52;
  const gap = 8;
  const total = slots.length * w + (slots.length - 1) * gap;
  let x = (VIEW_W - total) / 2;
  const y = VIEW_H - h - 12;
  ctx.font = 'bold 12px system-ui, sans-serif';
  slots.forEach((slot, i) => {
    const count = slot.key === 'torch' ? (world.player.torch ? 1 : 0) : world.inv[slot.key];
    ctx.fillStyle = count > 0 ? 'rgba(16,22,16,0.8)' : 'rgba(16,22,16,0.55)';
    rr(ctx, x, y, w, h, 8);
    ctx.fill();
    ctx.strokeStyle = count > 0 ? '#ff9a3d' : 'rgba(255,255,255,0.25)';
    ctx.lineWidth = count > 0 ? 2 : 1;
    rr(ctx, x, y, w, h, 8);
    ctx.stroke();
    // Icon.
    ctx.fillStyle = slot.color;
    if (slot.key === 'wood') ctx.fillRect(x + 14, y + 12, 22, 9);
    if (slot.key === 'stone') { ctx.beginPath(); ctx.arc(x + 25, y + 16, 9, 0, Math.PI * 2); ctx.fill(); }
    if (slot.key === 'berry') {
      for (const [dx, dy] of [[20, 14], [28, 19], [22, 21]]) {
        ctx.beginPath(); ctx.arc(x + dx, y + dy, 4, 0, Math.PI * 2); ctx.fill();
      }
    }
    if (slot.key === 'fibre') {
      ctx.strokeStyle = slot.color; ctx.lineWidth = 2;
      for (let k = 0; k < 3; k += 1) {
        ctx.beginPath(); ctx.moveTo(x + 18 + k * 6, y + 22); ctx.lineTo(x + 20 + k * 6, y + 10); ctx.stroke();
      }
    }
    if (slot.key === 'torch') {
      ctx.beginPath(); ctx.arc(x + 25, y + 15, 6, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#6b4423'; ctx.fillRect(x + 23, y + 18, 4, 8);
    }
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center';
    ctx.fillText(slot.label, x + w / 2, y + 34);
    ctx.font = 'bold 15px system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(String(count), x + w - 8, y + 15);
    ctx.font = 'bold 12px system-ui, sans-serif';
    ctx.textAlign = 'center';
    if (i === 2) {
      ctx.fillStyle = '#ffb3b3';
      ctx.fillText('[Q] eat', x + w / 2, y + h - 6);
    }
    x += w + gap;
  });
}

function drawBuildMenu(ctx, world) {
  const items = [
    { key: '1', name: 'Campfire', cost: '5 wood + 3 stone', ok: world.inv.wood >= 5 && world.inv.stone >= 3 },
    { key: '2', name: 'Shelter', cost: '8 wood + 4 fibre', ok: world.inv.wood >= 8 && world.inv.fibre >= 4 },
    { key: '3', name: 'Torch', cost: '2 wood + 1 fibre', ok: !world.player.torch && world.inv.wood >= 2 && world.inv.fibre >= 1 },
  ];
  ctx.font = '12px system-ui, sans-serif';
  const w = 218;
  const h = 22 + items.length * 20;
  const x = VIEW_W - w - 12;
  const y = VIEW_H - h - 12;
  ctx.fillStyle = 'rgba(10,14,10,0.72)';
  rr(ctx, x, y, w, h, 8);
  ctx.fill();
  ctx.fillStyle = '#ffd98a';
  ctx.font = 'bold 12px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('BUILD  (press a key)', x + 10, y + 15);
  ctx.font = '12px system-ui, sans-serif';
  items.forEach((it, i) => {
    ctx.fillStyle = it.ok ? '#b8f0a0' : '#9aa093';
    ctx.fillText(`[${it.key}] ${it.name} — ${it.cost}`, x + 10, y + 36 + i * 20);
  });
}

function drawPrompt(ctx, world) {
  const p = world.player;
  let text = '';
  const near = nearestResource(world, PLAYER.gatherRange);
  const fire = nearestStructure(world, 'campfire', 100);
  const shelter = nearestStructure(world, 'shelter', 100);
  if (near) {
    const def = NODE[near.node.kind];
    text = `Hold E — ${def.verb} ${def.label}  (${near.node.hits} left)`;
  } else if (fire && !fire.struct.lit) {
    text = world.inv.wood >= 1 ? 'Press E — feed 1 wood to relight the campfire' : 'Campfire is out — bring wood to relight it';
  } else if (shelter && isNight(world)) {
    text = 'Press E — sleep in the shelter until dawn';
  }
  if (!text) return;
  ctx.font = 'bold 14px system-ui, sans-serif';
  const w = ctx.measureText(text).width + 24;
  const x = (VIEW_W - w) / 2;
  const y = VIEW_H - 92;
  ctx.fillStyle = 'rgba(10,14,10,0.78)';
  rr(ctx, x, y, w, 30, 8);
  ctx.fill();
  ctx.fillStyle = '#ffe9a8';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, VIEW_W / 2, y + 15);
}

function drawHUD(ctx, world) {
  const p = world.player;
  // Top-left: vitals.
  ctx.fillStyle = 'rgba(10,14,10,0.72)';
  rr(ctx, 10, 10, 250, 74, 10);
  ctx.fill();
  ctx.fillStyle = '#ffd98a';
  ctx.font = 'bold 13px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText('EMBERFALL VALE', 20, 28);
  bar(ctx, 20, 36, 230, 16, p.hp / PLAYER.maxHp, p.hp < 30 ? '#ff4b2e' : '#e2483d', '♥ HP', `${Math.ceil(p.hp)}`);
  bar(ctx, 20, 56, 230, 16, p.hunger / PLAYER.maxHunger, p.hunger < 25 ? '#ff8c2e' : '#e8912d', '🍖 Hunger', `${Math.ceil(p.hunger)}`);
  // Top-centre: day dial.
  timeDial(ctx, world, VIEW_W / 2, 40, 26);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 13px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(isNight(world) ? '🌙 NIGHT — wolves prowl' : isDusk(world) ? '🌇 DUSK — find firelight' : '☀️ DAYTIME', VIEW_W / 2, 114);
  // Top-right: objective.
  ctx.fillStyle = 'rgba(10,14,10,0.72)';
  rr(ctx, VIEW_W - 262, 10, 252, 56, 10);
  ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 12px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('OBJECTIVE', VIEW_W - 250, 28);
  ctx.font = '12px system-ui, sans-serif';
  ctx.fillStyle = '#ffe9a8';
  ctx.fillText(`Survive until dawn of Day ${WIN_DAY}`, VIEW_W - 250, 46);
  ctx.fillStyle = '#cfe8c0';
  ctx.fillText(`Gathered ${world.stats.gathered} · Built ${world.stats.built} · Wolves driven off ${world.stats.drivenOff}`, VIEW_W - 250, 60 - 2);
  // Messages, bottom-left above the controls line.
  ctx.font = '12px system-ui, sans-serif';
  ctx.textAlign = 'left';
  world.messages.slice(-3).forEach((m, i) => {
    const age = world.elapsed - m.at;
    if (age > 9) return;
    ctx.fillStyle = `rgba(255,255,255,${clamp(1 - (age - 6) / 3, 0.25, 0.95)})`;
    ctx.fillText(m.text, 14, VIEW_H - 108 + i * 16);
  });
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.font = '12px system-ui, sans-serif';
  ctx.fillText('WASD move · E gather · Q eat berry · Click = axe swing · M mute', 14, VIEW_H - 12 + 0);
  drawInventory(ctx, world);
  drawBuildMenu(ctx, world);
  drawPrompt(ctx, world);
  // Low-health vignette.
  if (p.hp < 30 && world.screen === 'play') {
    const pulse = 0.12 + 0.08 * Math.sin(world.elapsed * 5);
    ctx.fillStyle = `rgba(255,30,20,${pulse})`;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  }
  // Floaters.
  ctx.font = 'bold 13px system-ui, sans-serif';
  ctx.textAlign = 'center';
  for (const f of world.floaters) {
    ctx.fillStyle = f.color;
    ctx.globalAlpha = clamp(f.life, 0, 1);
    ctx.fillText(f.text, f.x - world._camX, f.y - world._camY);
  }
  ctx.globalAlpha = 1;
}

function drawPanel(ctx, title, lines, accent) {
  const w = 560;
  const h = 150 + lines.length * 26;
  const x = (VIEW_W - w) / 2;
  const y = (VIEW_H - h) / 2;
  ctx.fillStyle = 'rgba(8,12,8,0.88)';
  rr(ctx, x, y, w, h, 14);
  ctx.fill();
  ctx.strokeStyle = accent;
  ctx.lineWidth = 2;
  rr(ctx, x, y, w, h, 14);
  ctx.stroke();
  ctx.fillStyle = accent;
  ctx.font = 'bold 30px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(title, VIEW_W / 2, y + 52);
  ctx.fillStyle = '#fff';
  ctx.font = '15px system-ui, sans-serif';
  lines.forEach((line, i) => ctx.fillText(line, VIEW_W / 2, y + 92 + i * 26));
}

export function drawWorld(ctx, world, cam) {
  const t = world.elapsed;
  const shakeX = world.shake > 0 ? (Math.random() - 0.5) * world.shake * 22 : 0;
  const shakeY = world.shake > 0 ? (Math.random() - 0.5) * world.shake * 22 : 0;
  const c = { x: cam.x + shakeX, y: cam.y + shakeY };
  world._camX = c.x;
  world._camY = c.y;
  ctx.save();
  ctx.translate(-c.x, -c.y);
  drawGround(ctx, world, c);
  // World edge: the vale fades into mist.
  ctx.strokeStyle = 'rgba(220,230,220,0.5)';
  ctx.lineWidth = 3;
  ctx.strokeRect(20, 20, WORLD_W - 40, WORLD_H - 40);
  const drawables = [];
  for (const r of world.resources) drawables.push({ y: r.y, fn: () => {
    if (r.kind === 'tree') drawTree(ctx, r, t);
    else if (r.kind === 'rock') drawRock(ctx, r);
    else if (r.kind === 'bush') drawBush(ctx, r, t);
    else drawTuft(ctx, r, t);
  } });
  for (const s of world.structures) drawables.push({ y: s.y, fn: () => {
    if (s.kind === 'campfire') drawCampfire(ctx, s, t);
    else drawShelter(ctx, s);
  } });
  for (const w of world.wolves) drawables.push({ y: w.y, fn: () => drawWolf(ctx, w, t) });
  drawables.push({ y: world.player.y, fn: () => drawPlayer(ctx, world, t) });
  drawables.sort((a, b) => a.y - b.y);
  for (const d of drawables) d.fn();
  // Particles.
  for (const pt of world.particles) {
    ctx.globalAlpha = clamp(pt.life / pt.max, 0, 1);
    ctx.fillStyle = pt.color;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.restore();
  drawLighting(ctx, world, c);
}

export function drawScreen(ctx, world, cam, statusEl) {
  ctx.clearRect(0, 0, VIEW_W, VIEW_H);
  if (world.screen === 'title') {
    drawWorld(ctx, world, cam);
    ctx.fillStyle = 'rgba(6,10,8,0.55)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    ctx.fillStyle = '#ffd98a';
    ctx.font = 'bold 64px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText('EMBERFALL VALE', VIEW_W / 2, 210);
    ctx.fillStyle = '#fff';
    ctx.font = '20px Georgia, serif';
    ctx.fillText('A lone ember-keeper. Three nights. One dawn to reach.', VIEW_W / 2, 252);
    ctx.font = '16px system-ui, sans-serif';
    ctx.fillStyle = '#ffe9a8';
    ctx.fillText('Gather wood, stone, berries and fibre · Build a campfire, a shelter, a torch', VIEW_W / 2, 300);
    ctx.fillText('Eat berries to stay fed · Ash-wolves prowl at night — firelight holds them back', VIEW_W / 2, 326);
    ctx.fillText('Survive until dawn of Day 4 to win', VIEW_W / 2, 352);
    ctx.fillStyle = '#b8f0a0';
    ctx.font = 'bold 22px system-ui, sans-serif';
    const blink = Math.sin(world.elapsed * 3) > -0.2;
    if (blink) ctx.fillText('— Press ENTER to begin —', VIEW_W / 2, 420);
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ctx.font = '14px system-ui, sans-serif';
    ctx.fillText('WASD / arrows — move      E — gather / build      Q — eat a berry      Click — swing your axe', VIEW_W / 2, 470);
    ctx.fillText('1 campfire · 2 shelter · 3 torch      M — mute', VIEW_W / 2, 494);
    if (statusEl) statusEl.textContent = 'Emberfall Vale. Press Enter to begin. Survive until dawn of day 4.';
    return;
  }
  drawWorld(ctx, world, cam);
  drawHUD(ctx, world);
  if (world.screen === 'over') {
    ctx.fillStyle = 'rgba(10,4,4,0.55)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    drawPanel(ctx, 'THE EMBER DIES', [
      `You fell on Day ${world.day} — the vale keeps its silence.`,
      `Gathered ${world.stats.gathered} · Built ${world.stats.built} · Berries eaten ${world.stats.eaten}`,
      `Wolves driven off ${world.stats.drivenOff} · Nights survived ${world.stats.nights}`,
      'Press R to try again',
    ], '#ff6b6b');
    if (statusEl) statusEl.textContent = `Game over on day ${world.day}. Press R to try again.`;
  } else if (world.screen === 'win') {
    ctx.fillStyle = 'rgba(8,14,6,0.45)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    drawPanel(ctx, 'DAWN OF DAY 4 — YOU SURVIVED', [
      'The last ash-wolf slinks away as the sun clears the pines.',
      'Emberfall Vale is yours, keeper. The fire never went out.',
      `Gathered ${world.stats.gathered} · Built ${world.stats.built} · Berries eaten ${world.stats.eaten}`,
      `Wolves driven off ${world.stats.drivenOff} · Nights survived ${world.stats.nights}`,
      'Press R to play again',
    ], '#ffd23e');
    if (statusEl) statusEl.textContent = 'You survived Emberfall Vale. Press R to play again.';
  } else if (statusEl) {
    const p = world.player;
    statusEl.textContent = `Day ${world.day}, health ${Math.ceil(p.hp)}, hunger ${Math.ceil(p.hunger)}. Wood ${world.inv.wood}, stone ${world.inv.stone}, berries ${world.inv.berry}, fibre ${world.inv.fibre}.`;
  }
}
