// AURORA POST — brass, parchment and postage stamps.
//
// The interface is drawn, never defaulted: round brass gauges with
// needles, a stamped manifest card for the route, a route ribbon
// minimap with lantern markers, and a logbook that collects a
// postmark for every route flown. No system-font HUD text floating
// over the sky.

import { clamp, windAt, windBandAt, iceState, oilRangeKm, ACHIEVEMENTS } from './engine.js';
import { ROUTES } from './world.js';
import { VIEW_W, VIEW_H } from './render.js';

const PARCH = '#ede2c8', INK = '#261c15', BRASS = '#c89b4f', RED = '#b23a2e';

function panel(ctx, x, y, w, h, r = 10) {
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.45)';
  ctx.shadowBlur = 14;
  ctx.shadowOffsetY = 4;
  ctx.fillStyle = 'rgba(24,20,16,0.78)';
  ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fill();
  ctx.restore();
  ctx.strokeStyle = 'rgba(200,155,79,0.75)';
  ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.stroke();
  ctx.strokeStyle = 'rgba(200,155,79,0.28)';
  ctx.beginPath(); ctx.roundRect(x + 4, y + 4, w - 8, h - 8, r - 3); ctx.stroke();
}

function gauge(ctx, x, y, r, value, min, max, label, unit, danger) {
  const a0 = Math.PI * 0.78, a1 = Math.PI * 2.22;
  const t = clamp((value - min) / (max - min), 0, 1);
  // Brass bezel + parchment face.
  const bezel = ctx.createRadialGradient(x - r * 0.3, y - r * 0.3, r * 0.2, x, y, r);
  bezel.addColorStop(0, '#e3c07e');
  bezel.addColorStop(0.75, BRASS);
  bezel.addColorStop(1, '#8a6a34');
  ctx.fillStyle = bezel;
  ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
  ctx.fillStyle = PARCH;
  ctx.beginPath(); ctx.arc(x, y, r - 5, 0, 7); ctx.fill();
  // Danger arc.
  if (danger) {
    ctx.strokeStyle = RED;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(x, y, r - 11, a0 + (a1 - a0) * danger[0], a0 + (a1 - a0) * danger[1]);
    ctx.stroke();
  }
  // Ticks.
  ctx.strokeStyle = INK;
  for (let i = 0; i <= 10; i++) {
    const a = a0 + (a1 - a0) * (i / 10);
    const r1 = r - 12, r2 = r - (i % 5 === 0 ? 19 : 15.5);
    ctx.lineWidth = i % 5 === 0 ? 2 : 1.1;
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(a) * r1, y + Math.sin(a) * r1);
    ctx.lineTo(x + Math.cos(a) * r2, y + Math.sin(a) * r2);
    ctx.stroke();
  }
  // Needle.
  const na = a0 + (a1 - a0) * t;
  ctx.strokeStyle = '#8e2b21';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(x - Math.cos(na) * 7, y - Math.sin(na) * 7);
  ctx.lineTo(x + Math.cos(na) * (r - 14), y + Math.sin(na) * (r - 14));
  ctx.stroke();
  ctx.fillStyle = '#5a4426';
  ctx.beginPath(); ctx.arc(x, y, 4, 0, 7); ctx.fill();
  ctx.fillStyle = INK;
  ctx.textAlign = 'center';
  ctx.font = '700 9.5px Georgia, serif';
  ctx.fillText(label, x, y + r * 0.66);
  ctx.font = '600 8.5px Georgia, serif';
  ctx.fillStyle = 'rgba(38,28,21,0.65)';
  ctx.fillText(unit, x, y + r * 0.66 + 10);
}

export function drawHUD(ctx, game) {
  const { plane, world, score, combo, time, delivered } = game;
  const route = world.route;

  // Gauge cluster, bottom-left on a leather strap.
  panel(ctx, 18, VIEW_H - 128, 300, 112, 14);
  gauge(ctx, 78, VIEW_H - 72, 46, game.speedKmh, 0, 220, 'AIRSPEED', 'km/h', [0, 0.16]);
  gauge(ctx, 178, VIEW_H - 72, 46, plane.y, 0, 640, 'ALTITUDE', 'metres', null);
  gauge(ctx, 272, VIEW_H - 72, 40, plane.oil, 0, 100, 'LAMP OIL', '%', [0, 0.18]);

  // Hull + ice bars above the gauges. The ice bar is labelled in
  // the postmaster's words so the warning escalates in language,
  // not just in length.
  bar(ctx, 26, VIEW_H - 152, 140, 'HULL', plane.hull / 100, '#7fae6a');
  if (plane.ice > 0.02) bar(ctx, 178, VIEW_H - 152, 132, iceState(plane).label, plane.ice, '#bfe0f5');
  // Lamp-oil range planning readout under the gauge strap.
  ctx.textAlign = 'left';
  ctx.font = 'italic 11.5px Georgia, serif';
  ctx.fillStyle = plane.oil < 22 ? '#ff9a7a' : 'rgba(237,226,200,0.72)';
  ctx.fillText(`lamp oil ≈ ${oilRangeKm(plane).toFixed(1)} km at this throttle`, 26, VIEW_H - 160);

  // Manifest card, top-left: route, parcels, deliveries stamped.
  panel(ctx, 18, 16, 292, 118, 10);
  ctx.textAlign = 'left';
  ctx.fillStyle = PARCH;
  ctx.font = '700 16px Georgia, serif';
  ctx.fillText(route.name.toUpperCase(), 36, 44);
  ctx.font = 'italic 12.5px Georgia, serif';
  ctx.fillStyle = 'rgba(237,226,200,0.75)';
  ctx.fillText(`${game.difficultyLabel} · ${formatTime(time)}`, 36, 64);
  // Parcel pips: filled = aboard, stamped = delivered.
  for (let i = 0; i < route.drops; i++) {
    const px = 38 + i * 34, py = 80;
    if (i < delivered) {
      ctx.save();
      ctx.translate(px + 11, py + 11);
      ctx.rotate(-0.18);
      ctx.strokeStyle = 'rgba(255,150,120,0.9)';
      ctx.lineWidth = 1.8;
      ctx.beginPath(); ctx.arc(0, 0, 12, 0, 7); ctx.stroke();
      ctx.fillStyle = 'rgba(255,150,120,0.95)';
      ctx.font = '700 13px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.fillText('✓', 0, 5);
      ctx.restore();
    } else {
      ctx.fillStyle = i - delivered < plane.parcels ? '#a97c46' : 'rgba(237,226,200,0.18)';
      ctx.beginPath(); ctx.roundRect(px, py, 22, 17, 3); ctx.fill();
      ctx.strokeStyle = 'rgba(70,45,20,0.7)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(px, py + 8.5); ctx.lineTo(px + 22, py + 8.5);
      ctx.moveTo(px + 11, py); ctx.lineTo(px + 11, py + 17);
      ctx.stroke();
    }
  }
  ctx.textAlign = 'left';
  ctx.fillStyle = PARCH;
  ctx.font = '700 15px Georgia, serif';
  ctx.fillText(`SCORE ${score}`, 36, 124);
  if (combo > 1) {
    ctx.fillStyle = '#ffd98a';
    ctx.fillText(`×${combo} COMBO`, 170, 124);
  }

  drawRouteRibbon(ctx, game);
  drawRaceChip(ctx, game);

  // Warnings, centre-top, stamped in red.
  const warn = plane.stalled ? '⚠ STALL — NOSE DOWN'
    : plane.oil <= 0 ? '⚠ OUT OF LAMP OIL — GLIDE TO A DOCK'
    : plane.ice > 0.72 ? '⚠ WING ICED — FIND A THERMAL'
    : plane.hull < 30 ? '⚠ HULL FAILING — LAND GENTLY' : null;
  if (warn && Math.floor(time * 2.4) % 2 === 0) {
    ctx.font = '700 19px Georgia, serif';
    ctx.textAlign = 'center';
    const w = ctx.measureText(warn).width + 36;
    panel(ctx, VIEW_W / 2 - w / 2, 18, w, 38, 8);
    ctx.fillStyle = '#ff9a7a';
    ctx.fillText(warn, VIEW_W / 2, 43);
  }

  // Context prompt, bottom-centre.
  if (game.prompt) {
    ctx.font = '600 16px Georgia, serif';
    ctx.textAlign = 'center';
    const w = ctx.measureText(game.prompt).width + 40;
    panel(ctx, VIEW_W / 2 - w / 2, VIEW_H - 58, w, 40, 10);
    ctx.fillStyle = PARCH;
    ctx.fillText(game.prompt, VIEW_W / 2, VIEW_H - 32);
  }

  // Floating score popups.
  for (const p of game.popups) {
    ctx.globalAlpha = clamp(p.life, 0, 1);
    ctx.font = `700 ${p.size}px Georgia, serif`;
    ctx.textAlign = 'center';
    ctx.fillStyle = p.color;
    ctx.shadowColor = 'rgba(0,0,0,0.6)';
    ctx.shadowBlur = 6;
    ctx.fillText(p.text, p.x, p.y);
    ctx.shadowBlur = 0;
    ctx.globalAlpha = 1;
  }
}

// The race chip, top-right: where you stand against Vesper, how
// many of her aurora hoops you have threaded, and whether her
// slipstream has hold of you. The race is always on screen
// because the race is always happening.
function drawRaceChip(ctx, game) {
  if (!game.racePos) return;
  const x = VIEW_W - 326, y = 16, w = 308, h = 74;
  panel(ctx, x, y, w, h, 10);
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(142,240,200,0.92)';
  ctx.font = '700 12px Georgia, serif';
  ctx.fillText('✦ THE VESPER RACE', x + 16, y + 24);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#ffd98a';
  ctx.font = '700 13px Georgia, serif';
  ctx.fillText(`◯ ${game.hoopsThreadedCount ?? 0}/${game.hoopsTotal ?? 0} hoops`, x + w - 16, y + 24);
  ctx.textAlign = 'left';
  ctx.fillStyle = PARCH;
  ctx.font = '700 18px Georgia, serif';
  ctx.fillText(game.racePos.label, x + 16, y + 50);
  if (game.slipLabel) {
    ctx.textAlign = 'left';
    ctx.fillStyle = '#8ef0c8';
    ctx.font = '700 12.5px Georgia, serif';
    ctx.fillText(`≋ ${game.slipLabel}`, x + 16, y + 67);
  } else if (game.vesperLine && game.time - (game.vesperLineAt ?? -99) < 7) {
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(237,226,200,0.78)';
    ctx.font = 'italic 11.5px Georgia, serif';
    const line = game.vesperLine.length > 52 ? `${game.vesperLine.slice(0, 51)}…` : game.vesperLine;
    ctx.fillText(line, x + 16, y + 67);
  }
  ctx.textAlign = 'left';
}

function bar(ctx, x, y, w, label, t, color) {
  ctx.fillStyle = 'rgba(24,20,16,0.72)';
  ctx.beginPath(); ctx.roundRect(x, y, w, 17, 6); ctx.fill();
  ctx.strokeStyle = 'rgba(200,155,79,0.6)';
  ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.roundRect(x, y, w, 17, 6); ctx.stroke();
  ctx.fillStyle = color;
  if (t > 0.01) {
    ctx.beginPath(); ctx.roundRect(x + 2, y + 2, (w - 4) * clamp(t, 0, 1), 13, 4); ctx.fill();
  }
  ctx.fillStyle = INK;
  ctx.font = '700 10px Georgia, serif';
  ctx.textAlign = 'left';
  ctx.fillText(label, x + 8, y + 12.5);
}

function drawRouteRibbon(ctx, game) {
  const { world, plane } = game;
  const route = world.route;
  const x = 350, y = 22, w = VIEW_W - 700, h = 30;
  panel(ctx, x - 12, y - 8, w + 24, h + 16, 10);
  // The ribbon itself: a stitched line across the route.
  ctx.strokeStyle = 'rgba(237,226,200,0.55)';
  ctx.lineWidth = 2;
  ctx.setLineDash([5, 5]);
  ctx.beginPath(); ctx.moveTo(x, y + h / 2); ctx.lineTo(x + w, y + h / 2); ctx.stroke();
  ctx.setLineDash([]);
  const px = (wx) => x + (wx / route.length) * w;
  for (const d of world.docks) {
    ctx.fillStyle = d.final ? '#ffd98a' : BRASS;
    ctx.beginPath(); ctx.arc(px(d.x), y + h / 2, d.final ? 5 : 4, 0, 7); ctx.fill();
  }
  for (const t of world.targets) {
    ctx.fillStyle = t.done ? 'rgba(140,220,150,0.9)' : '#ff9a7a';
    ctx.save();
    ctx.translate(px(t.x), y + h / 2 - 9);
    ctx.rotate(Math.PI / 4);
    ctx.fillRect(-3.4, -3.4, 6.8, 6.8);
    ctx.restore();
  }
  for (const hook of world.hooks) {
    if (hook.taken) continue;
    ctx.strokeStyle = '#ffd98a';
    ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.arc(px(hook.x), y + h / 2 + 10, 3.6, 0.3, 5.2); ctx.stroke();
  }
  // The little plane marker.
  ctx.save();
  ctx.translate(px(plane.x), y + h / 2);
  ctx.fillStyle = '#fff3d6';
  ctx.beginPath();
  ctx.moveTo(8, 0); ctx.lineTo(-6, -4.5); ctx.lineTo(-3, 0); ctx.lineTo(-6, 4.5);
  ctx.closePath(); ctx.fill();
  ctx.restore();
  // Wind readout for the band you are in, named like the pilots
  // name it — the band change is the aiming information.
  const wNow = windAt(plane.y, route);
  const band = windBandAt(plane.y);
  ctx.fillStyle = 'rgba(237,226,200,0.85)';
  ctx.font = '600 11.5px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText(`${band.name} · wind ${wNow > 0 ? '→' : wNow < 0 ? '←' : '·'} ${Math.abs(wNow)} m/s`, x + w / 2, y + h + 2);
}

export function formatTime(sec) {
  const m = Math.floor(sec / 60), s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

// --- Screens ------------------------------------------------------------

export function drawTitle(ctx, game, time) {
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(6,9,20,0.16)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  // Title block, upper-left negative space.
  ctx.fillStyle = '#ffd98a';
  ctx.font = '600 15px Georgia, serif';
  ctx.fillText('T H E   S N O W L I N E   P O S T A L   S E R V I C E', 64, 92);
  ctx.fillStyle = PARCH;
  ctx.font = '700 84px Georgia, serif';
  ctx.shadowColor = 'rgba(0,0,0,0.55)';
  ctx.shadowBlur = 18;
  ctx.fillText('AURORA POST', 58, 172);
  ctx.shadowBlur = 0;
  ctx.font = 'italic 21px Georgia, serif';
  ctx.fillStyle = 'rgba(237,226,200,0.88)';
  ctx.fillText('Every letter you deliver lifts the sun.', 64, 208);
  ctx.strokeStyle = BRASS;
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(64, 228); ctx.lineTo(470, 228); ctx.stroke();

  // Route cards. Every post road is open from the first morning:
  // Vesper races all three, and a sealed card is just a game
  // refusing to be played. Difficulty is the pilot's choice,
  // never a locked door.
  ROUTES.forEach((route, i) => {
    const x = 64 + i * 272, y = 268, w = 252, h = 168;
    const selected = game.routeIndex === i;
    panel(ctx, x, y, w, h, 12);
    if (selected) {
      ctx.strokeStyle = '#ffd98a';
      ctx.lineWidth = 2.6;
      ctx.beginPath(); ctx.roundRect(x - 3, y - 3, w + 6, h + 6, 14); ctx.stroke();
    }
    ctx.fillStyle = PARCH;
    ctx.font = '700 18px Georgia, serif';
    ctx.fillText(`${i + 1}. ${route.name}`, x + 18, y + 36);
    ctx.font = '13px Georgia, serif';
    ctx.fillStyle = 'rgba(237,226,200,0.86)';
    wrapText(ctx, route.brief, x + 18, y + 60, w - 36, 18);
    if (route.weather) {
      ctx.font = 'italic 12px Georgia, serif';
      ctx.fillStyle = 'rgba(168,224,196,0.9)';
      ctx.fillText(`☄ ${route.weather.note}`, x + 18, y + h - 40);
    }
    const best = game.best[route.id];
    ctx.font = '700 14px Georgia, serif';
    ctx.fillStyle = '#ffd98a';
    ctx.fillText(best ? `BEST ${best.score} · GRADE ${best.grade}` : 'OPEN · RACE VESPER', x + 18, y + h - 18);
    if (best) drawPostmark(ctx, x + w - 42, y + h - 46, best.grade, -0.22);
  });

  // Difficulty + controls, bottom.
  panel(ctx, 64, 472, 800, 196, 12);
  ctx.fillStyle = PARCH;
  ctx.font = '700 16px Georgia, serif';
  ctx.fillText('POSTING', 88, 504);
  ['calm', 'breezy', 'tempest'].forEach((d, i) => {
    const x = 88 + i * 168;
    const sel = game.difficulty === d;
    ctx.fillStyle = sel ? BRASS : 'rgba(237,226,200,0.14)';
    ctx.beginPath(); ctx.roundRect(x, 518, 152, 36, 8); ctx.fill();
    ctx.fillStyle = sel ? INK : PARCH;
    ctx.font = '700 15px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText({ calm: 'CALM', breezy: 'BREEZY', tempest: 'TEMPEST' }[d], x + 76, 541);
    ctx.textAlign = 'left';
  });
  ctx.fillStyle = 'rgba(237,226,200,0.88)';
  ctx.font = '15px Georgia, serif';
  const lines = [
    '↑ ↓  pitch      W S  throttle      SPACE  hold to aim, release to drop      H  sky-hook      R  barrel roll',
    'Mouse / touch: steer with the pointer, hold to aim the drop, release to let go, double-click to roll',
    'Race Vesper, thread her hoops, tuck into her slipstream — every deed raises the dawn',
  ];
  lines.forEach((l, i) => ctx.fillText(l, 88, 586 + i * 23));
  ctx.fillStyle = '#ffd98a';
  ctx.font = `700 ${19 + Math.sin(time * 3) * 1.2}px Georgia, serif`;
  ctx.fillText('Press ENTER to take off', 88, 658);

  drawLogbookCard(ctx, game, 896, 472, 320, 196);
}

function drawPostmark(ctx, x, y, grade, rot) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.strokeStyle = 'rgba(255,140,110,0.9)';
  ctx.lineWidth = 2.2;
  ctx.beginPath(); ctx.arc(0, 0, 27, 0, 7); ctx.stroke();
  ctx.lineWidth = 1.1;
  ctx.beginPath(); ctx.arc(0, 0, 22, 0, 7); ctx.stroke();
  ctx.fillStyle = 'rgba(255,150,120,0.95)';
  ctx.font = '700 24px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText(grade, 0, 8);
  ctx.font = '700 7.5px Georgia, serif';
  ctx.fillText('SNOWLINE POST', 0, 18);
  ctx.restore();
}

function drawLogbookCard(ctx, game, x, y, w, h) {
  panel(ctx, x, y, w, h, 12);
  ctx.textAlign = 'left';
  ctx.fillStyle = PARCH;
  ctx.font = '700 16px Georgia, serif';
  ctx.fillText('POSTAL LOGBOOK', x + 20, y + 34);
  ctx.font = '13px Georgia, serif';
  ROUTES.forEach((route, i) => {
    const best = game.best[route.id];
    ctx.fillStyle = 'rgba(237,226,200,0.85)';
    ctx.fillText(route.name, x + 20, y + 62 + i * 24);
    ctx.fillStyle = '#ffd98a';
    ctx.textAlign = 'right';
    ctx.fillText(best ? `${best.score} · ${best.grade}` : '—', x + w - 20, y + 62 + i * 24);
    ctx.textAlign = 'left';
  });
  const got = ACHIEVEMENTS.filter((a) => game.achievements[a.id]).length;
  ctx.fillStyle = 'rgba(237,226,200,0.75)';
  ctx.font = 'italic 12.5px Georgia, serif';
  ctx.fillText(`Commendations ${got} / ${ACHIEVEMENTS.length} — press L to read them`, x + 20, y + h - 20);
}

export function drawLogbook(ctx, game) {
  ctx.fillStyle = 'rgba(6,9,20,0.62)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  const x = VIEW_W / 2 - 360, y = 84, w = 720, h = 552;
  panel(ctx, x, y, w, h, 16);
  ctx.textAlign = 'center';
  ctx.fillStyle = PARCH;
  ctx.font = '700 30px Georgia, serif';
  ctx.fillText('POSTAL LOGBOOK', VIEW_W / 2, y + 54);
  ctx.font = 'italic 14px Georgia, serif';
  ctx.fillStyle = 'rgba(237,226,200,0.75)';
  ctx.fillText('Commendations of the Snowline Postal Service', VIEW_W / 2, y + 80);
  ACHIEVEMENTS.forEach((a, i) => {
    const col = i % 2, row = Math.floor(i / 2);
    const ax = x + 44 + col * 340, ay = y + 108 + row * 82;
    const got = game.achievements[a.id];
    ctx.save();
    ctx.globalAlpha = got ? 1 : 0.42;
    // Stamp with perforated edge.
    ctx.fillStyle = got ? '#31486e' : '#232c40';
    ctx.beginPath(); ctx.roundRect(ax, ay, 64, 76, 4); ctx.fill();
    ctx.strokeStyle = 'rgba(237,226,200,0.8)';
    ctx.setLineDash([3, 4]);
    ctx.strokeRect(ax + 4, ay + 4, 56, 68);
    ctx.setLineDash([]);
    ctx.fillStyle = '#ffd98a';
    ctx.font = '700 26px Georgia, serif';
    ctx.fillText(got ? '✦' : '?', ax + 32, ay + 46);
    ctx.textAlign = 'left';
    ctx.fillStyle = PARCH;
    ctx.font = '700 16px Georgia, serif';
    ctx.fillText(a.name, ax + 80, ay + 30);
    ctx.font = 'italic 13px Georgia, serif';
    ctx.fillStyle = 'rgba(237,226,200,0.78)';
    wrapText(ctx, a.hint, ax + 80, ay + 52, 228, 17);
    ctx.restore();
    ctx.textAlign = 'center';
  });
  ctx.fillStyle = '#ffd98a';
  ctx.font = '600 15px Georgia, serif';
  ctx.fillText('Press L or ESC to close the logbook', VIEW_W / 2, y + h - 26);
}

export function drawResults(ctx, game) {
  const r = game.result;
  ctx.fillStyle = 'rgba(6,9,20,0.45)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  const x = VIEW_W / 2 - 330, y = 70, w = 660, h = 566;
  panel(ctx, x, y, w, h, 16);
  ctx.textAlign = 'center';
  ctx.fillStyle = PARCH;
  ctx.font = '700 34px Georgia, serif';
  ctx.fillText(r.title, VIEW_W / 2, y + 62);
  ctx.font = 'italic 16px Georgia, serif';
  ctx.fillStyle = 'rgba(237,226,200,0.82)';
  ctx.fillText(r.subtitle, VIEW_W / 2, y + 92);
  drawPostmark(ctx, x + w - 86, y + 92, r.grade, -0.24);

  ctx.textAlign = 'left';
  ctx.font = '16px Georgia, serif';
  r.lines.forEach((line, i) => {
    const ly = y + 140 + i * 30;
    ctx.fillStyle = 'rgba(237,226,200,0.85)';
    ctx.fillText(line[0], x + 64, ly);
    ctx.fillStyle = '#ffd98a';
    ctx.textAlign = 'right';
    ctx.fillText(line[1], x + w - 64, ly);
    ctx.textAlign = 'left';
    ctx.strokeStyle = 'rgba(200,155,79,0.25)';
    ctx.beginPath(); ctx.moveTo(x + 64, ly + 10); ctx.lineTo(x + w - 64, ly + 10); ctx.stroke();
  });
  ctx.textAlign = 'center';
  ctx.fillStyle = PARCH;
  ctx.font = '700 26px Georgia, serif';
  ctx.fillText(`TOTAL  ${r.score}`, VIEW_W / 2, y + h - 92);
  ctx.fillStyle = '#ffd98a';
  ctx.font = '600 16px Georgia, serif';
  ctx.fillText(r.nextLabel, VIEW_W / 2, y + h - 44);
}

export function drawPaused(ctx) {
  ctx.fillStyle = 'rgba(6,9,20,0.5)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.textAlign = 'center';
  ctx.fillStyle = PARCH;
  ctx.font = '700 40px Georgia, serif';
  ctx.fillText('HELD AT THE DOCK', VIEW_W / 2, VIEW_H / 2 - 12);
  ctx.font = 'italic 17px Georgia, serif';
  ctx.fillStyle = 'rgba(237,226,200,0.85)';
  ctx.fillText('Press P to fly on · ESC to abandon the route', VIEW_W / 2, VIEW_H / 2 + 26);
}

function wrapText(ctx, text, x, y, maxW, lineH) {
  const words = text.split(' ');
  let line = '', ly = y;
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxW && line) {
      ctx.fillText(line, x, ly);
      line = word; ly += lineH;
    } else line = test;
  }
  if (line) ctx.fillText(line, x, ly);
  return ly;
}
