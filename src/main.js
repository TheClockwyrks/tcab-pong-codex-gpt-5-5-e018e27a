const W = 1280;
const H = 720;
const PADDLE_W = 16;
const PADDLE_H = 110;
const PADDLE_HALF = PADDLE_H / 2;
const BALL_R = 11;
const HUMAN_SPEED = 720;
const AI_SPEED = 560;
const DT = 1 / 120;
const TAU = Math.PI * 2;
const COLORS = {
  bg: "#0b0e14",
  p1: "#3ae7c4",
  p2: "#ff5c8a",
  ball: "#f2f5f7",
  obstacle: "#ffb454",
  net: "#243044",
  text: "#e6edf3",
  secondary: "#8a94a6",
  panel: "#121722",
};
const MODES = [
  { id: "solo", label: "SOLO", ai: true },
  { id: "versus", label: "VERSUS", ai: false },
  { id: "gyre", label: "GYRE", ai: true, gyre: true },
];

const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
const keys = new Set();
const pressed = new Set();

let last = performance.now();
let acc = 0;
let audio;
let muted = false;

const game = {
  state: "title",
  menuIndex: 0,
  pauseIndex: 0,
  overIndex: 0,
  mode: MODES[0],
  scores: [0, 0],
  winner: 0,
  receiver: 0,
  countdown: 1,
  obstacleClock: 0,
  aiMemory: Array.from({ length: 18 }, () => 360),
  p1: paddle(56, 360),
  p2: paddle(1224, 360),
  ball: ball(),
  trail: [],
};

function paddle(x, y) {
  return { x, y, vy: 0 };
}

function ball() {
  return { x: 640, y: 360, vx: 0, vy: 0, speed: 520, spin: 0 };
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function roundRectPath(c, x, y, w, h, r) {
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}

function startMatch(mode) {
  game.mode = mode;
  game.state = "match";
  game.scores = [0, 0];
  game.winner = 0;
  game.receiver = 0;
  game.countdown = 1;
  game.obstacleClock = 0;
  game.p1 = paddle(56, 360);
  game.p2 = paddle(1224, 360);
  resetBall();
}

function resetBall() {
  game.ball = ball();
  game.trail = [{ x: 640, y: 360, age: 0 }];
  game.countdown = 1;
}

function serve() {
  const side = game.receiver === 0 ? -1 : 1;
  const angle = (game.receiver === 0 ? -0.18 : 0.18) + (game.scores[0] - game.scores[1]) * 0.015;
  game.ball.speed = 520;
  game.ball.spin = 0;
  game.ball.vx = side * game.ball.speed * Math.cos(angle);
  game.ball.vy = game.ball.speed * Math.sin(angle);
}

function score(player) {
  beep("score");
  game.scores[player] += 1;
  if (game.scores[player] >= 11 && game.scores[player] - game.scores[1 - player] >= 2) {
    game.winner = player;
    game.state = "over";
    game.overIndex = 0;
    return;
  }
  game.receiver = 1 - player;
  resetBall();
}

function obstaclePoses() {
  if (!game.mode.gyre) {
    return [
      { cx: 490, cy: 220, angle: 0 },
      { cx: 790, cy: 500, angle: 0 },
    ];
  }
  const s = Math.sin(TAU * game.obstacleClock / 3.6);
  const angle = game.obstacleClock * Math.PI / 3;
  return [
    { cx: 490, cy: 220 + 80 * s, angle },
    { cx: 790, cy: 500 - 80 * s, angle },
  ];
}

function tick(dt) {
  if (game.state !== "match") return;
  readPaddles(dt);
  if (game.mode.gyre) game.obstacleClock += dt;
  if (game.countdown > 0) {
    game.countdown = Math.max(0, game.countdown - dt);
    if (game.countdown === 0) serve();
    addTrail(dt);
    return;
  }
  stepBall(dt);
  addTrail(dt);
}

function readPaddles(dt) {
  const p1Dir = (keys.has("KeyS") || (!game.mode.ai && keys.has("ArrowDown")) ? 1 : 0) -
    (keys.has("KeyW") || (!game.mode.ai && keys.has("ArrowUp")) ? 1 : 0);
  const soloDir = (keys.has("KeyS") || keys.has("ArrowDown") ? 1 : 0) - (keys.has("KeyW") || keys.has("ArrowUp") ? 1 : 0);
  game.p1.vy = (game.mode.ai ? soloDir : p1Dir) * HUMAN_SPEED;
  movePaddle(game.p1, game.p1.vy, dt);

  if (game.mode.ai) {
    const target = aiTarget();
    const delta = target - game.p2.y;
    game.p2.vy = Math.abs(delta) <= 10 ? 0 : Math.sign(delta) * AI_SPEED;
  } else {
    const dir = (keys.has("ArrowDown") ? 1 : 0) - (keys.has("ArrowUp") ? 1 : 0);
    game.p2.vy = dir * HUMAN_SPEED;
  }
  movePaddle(game.p2, game.p2.vy, dt);
}

function movePaddle(p, vy, dt) {
  p.y = clamp(p.y + vy * dt, PADDLE_HALF, H - PADDLE_HALF);
}

function aiTarget() {
  game.aiMemory.push(game.ball.y);
  const delayed = game.aiMemory.shift() ?? game.ball.y;
  if (game.ball.vx > 0) return clamp(delayed + game.ball.spin * 0.025, PADDLE_HALF, H - PADDLE_HALF);
  return 360;
}

function stepBall(dt) {
  const b = game.ball;
  const speed = Math.hypot(b.vx, b.vy) || b.speed;
  const px = -b.vy / speed;
  const py = b.vx / speed;
  b.vx += px * b.spin * dt;
  b.vy += py * b.spin * dt;
  const newSpeed = Math.hypot(b.vx, b.vy);
  b.speed = newSpeed;
  b.spin *= Math.pow(0.5, dt / 0.8);
  b.x += b.vx * dt;
  b.y += b.vy * dt;

  if (b.y - BALL_R < 0) {
    b.y = BALL_R;
    b.vy = Math.abs(b.vy);
    beep("wall");
  } else if (b.y + BALL_R > H) {
    b.y = H - BALL_R;
    b.vy = -Math.abs(b.vy);
    beep("wall");
  }

  resolvePaddle(game.p1, 1);
  resolvePaddle(game.p2, -1);
  for (const o of obstaclePoses()) resolveObstacle(o);

  if (b.x < -BALL_R) score(1);
  if (b.x > W + BALL_R) score(0);
}

function resolvePaddle(p, outSign) {
  const b = game.ball;
  const left = p.x - PADDLE_W / 2;
  const right = p.x + PADDLE_W / 2;
  const top = p.y - PADDLE_HALF;
  const bottom = p.y + PADDLE_HALF;
  const qx = clamp(b.x, left, right);
  const qy = clamp(b.y, top, bottom);
  const dx = b.x - qx;
  const dy = b.y - qy;
  if (dx * dx + dy * dy > BALL_R * BALL_R) return;
  if ((outSign > 0 && b.vx >= 0) || (outSign < 0 && b.vx <= 0)) return;

  const offset = clamp((b.y - p.y) / PADDLE_HALF, -1, 1);
  const theta = offset * 55 * Math.PI / 180;
  b.speed = Math.min(Math.hypot(b.vx, b.vy) * 1.04, 980);
  b.vx = outSign * b.speed * Math.cos(theta);
  b.vy = b.speed * Math.sin(theta);
  b.spin = clamp(b.spin + p.vy * 0.85, -900, 900);
  b.x = outSign > 0 ? right + BALL_R : left - BALL_R;
  beep("paddle");
}

function resolveObstacle(o) {
  const b = game.ball;
  const cos = Math.cos(o.angle);
  const sin = Math.sin(o.angle);
  const dx = b.x - o.cx;
  const dy = b.y - o.cy;
  const lx = dx * cos + dy * sin;
  const ly = -dx * sin + dy * cos;
  const hw = 10;
  const hh = 70;
  const qx = clamp(lx, -hw, hw);
  const qy = clamp(ly, -hh, hh);
  let nxLocal = lx - qx;
  let nyLocal = ly - qy;
  let dist = Math.hypot(nxLocal, nyLocal);
  let penetration = BALL_R - dist;

  if (dist >= BALL_R) return;
  if (dist < 0.0001) {
    const px = hw - Math.abs(lx);
    const py = hh - Math.abs(ly);
    if (px < py) {
      nxLocal = lx < 0 ? -1 : 1;
      nyLocal = 0;
      penetration = BALL_R + px;
    } else {
      nxLocal = 0;
      nyLocal = ly < 0 ? -1 : 1;
      penetration = BALL_R + py;
    }
  } else {
    nxLocal /= dist;
    nyLocal /= dist;
  }

  const nx = nxLocal * cos - nyLocal * sin;
  const ny = nxLocal * sin + nyLocal * cos;
  const dot = b.vx * nx + b.vy * ny;
  if (dot < 0) {
    b.vx -= 2 * dot * nx;
    b.vy -= 2 * dot * ny;
    beep("wall");
  }
  b.x += nx * (penetration + 0.2);
  b.y += ny * (penetration + 0.2);
}

function addTrail(dt) {
  for (const p of game.trail) p.age += dt;
  const b = game.ball;
  const lastPoint = game.trail[game.trail.length - 1];
  if (!lastPoint || Math.hypot(b.x - lastPoint.x, b.y - lastPoint.y) > 2 || game.countdown > 0) {
    game.trail.push({ x: b.x, y: b.y, age: 0 });
  }
  game.trail = game.trail.filter((p) => p.age <= 0.15);
}

function render() {
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = COLORS.bg;
  ctx.fillRect(0, 0, W, H);
  if (game.state === "title") renderTitle();
  else if (game.state === "how") renderHow();
  else if (game.state === "over") renderOver();
  else {
    renderField(1);
    if (game.state === "paused") renderPause();
    if (game.state === "match" && game.countdown > 0) renderCountdown();
  }
}

function renderField(alpha = 1, showHud = true) {
  ctx.save();
  ctx.globalAlpha = alpha;
  drawNet();
  if (showHud) {
    drawScores();
    label(game.mode.label, 32, 43, 16, COLORS.secondary, "left", 6);
  }
  for (const o of obstaclePoses()) drawObstacle(o, alpha);
  drawPaddle(game.p1, COLORS.p1, alpha);
  drawPaddle(game.p2, COLORS.p2, alpha);
  drawTrail();
  drawBall(alpha);
  ctx.restore();
}

function drawNet() {
  ctx.save();
  ctx.strokeStyle = COLORS.net;
  ctx.lineWidth = 4;
  ctx.setLineDash([16, 14]);
  ctx.beginPath();
  ctx.moveTo(640, 24);
  ctx.lineTo(640, 700);
  ctx.stroke();
  ctx.restore();
}

function drawScores() {
  label(String(game.scores[0]).padStart(2, "0"), 520, 110, 78, COLORS.text, "center", 0, "700");
  label(String(game.scores[1]).padStart(2, "0"), 760, 110, 78, COLORS.text, "center", 0, "700");
}

function drawPaddle(p, color, alpha = 1) {
  glow(color, 22 * alpha);
  ctx.fillStyle = color;
  roundRectPath(ctx, p.x - PADDLE_W / 2, p.y - PADDLE_HALF, PADDLE_W, PADDLE_H, 8);
  ctx.fill();
  ctx.shadowBlur = 0;
}

function drawObstacle(o, alpha = 1) {
  ctx.save();
  ctx.translate(o.cx, o.cy);
  ctx.rotate(o.angle);
  glow(COLORS.obstacle, 24 * alpha);
  ctx.fillStyle = COLORS.obstacle;
  roundRectPath(ctx, -10, -70, 20, 140, 8);
  ctx.fill();
  ctx.restore();
}

function drawBall(alpha = 1) {
  glow(COLORS.ball, 18 * alpha);
  ctx.fillStyle = COLORS.ball;
  ctx.beginPath();
  ctx.arc(game.ball.x, game.ball.y, BALL_R, 0, TAU);
  ctx.fill();
  ctx.shadowBlur = 0;
}

function drawTrail() {
  if (game.trail.length < 2 || game.countdown > 0) return;
  const points = [...game.trail, { x: game.ball.x, y: game.ball.y, age: 0 }].sort((a, b) => b.age - a.age);
  for (let pass = 0; pass < 2; pass++) {
    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = pass === 0 ? "rgba(242,245,247,0.12)" : "rgba(242,245,247,0.52)";
    ctx.shadowColor = COLORS.ball;
    ctx.shadowBlur = pass === 0 ? 18 : 4;
    for (let i = 1; i < points.length; i++) {
      const age = points[i].age;
      const t = 1 - clamp(age / 0.15, 0, 1);
      ctx.lineWidth = (pass === 0 ? 22 : 13) * t;
      ctx.globalAlpha = t * t;
      ctx.beginPath();
      ctx.moveTo(points[i - 1].x, points[i - 1].y);
      ctx.lineTo(points[i].x, points[i].y);
      ctx.stroke();
    }
    ctx.restore();
  }
}

function glow(color, blur) {
  ctx.shadowColor = color;
  ctx.shadowBlur = blur;
}

function label(text, x, y, size, color, align = "center", spacing = 0, weight = "400") {
  ctx.save();
  ctx.fillStyle = color;
  ctx.font = `${weight} ${size}px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`;
  ctx.textAlign = align;
  ctx.textBaseline = "middle";
  if (spacing === 0) {
    ctx.fillText(text, x, y);
  } else {
    const chars = [...text];
    const widths = chars.map((ch) => ctx.measureText(ch).width);
    const total = widths.reduce((a, b) => a + b, 0) + spacing * (chars.length - 1);
    let cx = align === "center" ? x - total / 2 : x;
    for (let i = 0; i < chars.length; i++) {
      ctx.fillText(chars[i], cx, y);
      cx += widths[i] + spacing;
    }
  }
  ctx.restore();
}

function renderTitle() {
  renderTitleFurniture();
  glow(COLORS.p1, 28);
  label("CAROM", 640, 204, 132, COLORS.p1, "center", 0, "800");
  ctx.shadowBlur = 0;
  label("NEON PADDLE DUEL", 640, 314, 22, COLORS.secondary, "center", 18);
  const items = ["SOLO", "VERSUS", "GYRE", "HOW TO PLAY"];
  for (let i = 0; i < items.length; i++) {
    const y = 408 + i * 56;
    const selected = i === game.menuIndex;
    label(items[i], 640, y, 30, selected ? COLORS.text : COLORS.secondary, "center", 10);
    if (selected) {
      label(">", 535, y, 24, COLORS.p1);
      label("<", 733, y, 24, COLORS.p1);
    }
  }
  label("^  v  MOVE      ENTER  SELECT", 640, 678, 14, "#647086", "center", 9);
}

function renderTitleFurniture() {
  ctx.save();
  ctx.globalAlpha = 0.22;
  drawNet();
  drawPaddle({ x: 56, y: 305 }, COLORS.p1, 1);
  drawPaddle({ x: 1224, y: 435 }, COLORS.p2, 1);
  drawObstacle({ cx: 490, cy: 270, angle: 0.34 }, 1);
  drawObstacle({ cx: 790, cy: 450, angle: 0.34 }, 1);
  glow(COLORS.ball, 18);
  ctx.fillStyle = COLORS.ball;
  ctx.beginPath();
  ctx.arc(700, 330, BALL_R, 0, TAU);
  ctx.fill();
  ctx.restore();
}

function renderHow() {
  renderField(0.16);
  label("HOW TO PLAY", 640, 132, 54, COLORS.p1, "center", 5, "700");
  const lines = [
    "SOLO / GYRE: W/S OR ARROWS MOVE PLAYER ONE",
    "VERSUS: W/S LEFT PADDLE, ARROWS RIGHT PADDLE",
    "STRIKE WHILE MOVING TO ADD SPIN AND CURVE THE BALL",
    "BANK SHOTS AROUND THE MIDFIELD OBSTACLES",
    "FIRST TO 11 WINS, BUT ONLY BY TWO",
    "ESC RETURNS",
  ];
  lines.forEach((line, i) => label(line, 640, 245 + i * 48, i === 5 ? 20 : 24, i === 5 ? COLORS.secondary : COLORS.text, "center", 4));
}

function renderCountdown() {
  ctx.save();
  ctx.fillStyle = "rgba(11,14,20,0.20)";
  ctx.fillRect(0, 0, W, H);
  label("SERVE", 640, 315, 28, COLORS.secondary, "center", 8);
  label(String(Math.ceil(game.countdown)), 640, 374, 72, COLORS.text, "center", 0, "700");
  ctx.restore();
}

function renderPause() {
  panel(430, 188, 420, 344);
  label("PAUSED", 640, 260, 44, COLORS.p1, "center", 6, "700");
  ["RESUME", "RESTART", "QUIT TO MENU"].forEach((item, i) => {
    const y = 344 + i * 52;
    const selected = i === game.pauseIndex;
    label(item, 640, y, 28, selected ? COLORS.text : COLORS.secondary, "center", 8);
    if (selected) {
      label(">", 480, y, 22, COLORS.p1);
      label("<", 800, y, 22, COLORS.p1);
    }
  });
}

function renderOver() {
  renderField(0.16);
  panel(360, 132, 560, 456);
  label("MATCH OVER", 640, 201, 18, COLORS.secondary, "center", 10);
  label(`PLAYER ${game.winner + 1}`, 640, 258, 52, COLORS.p1, "center", 10, "800");
  label("WINS", 640, 316, 52, COLORS.p1, "center", 10, "800");
  label(`${String(game.scores[0]).padStart(2, "0")}  -  ${String(game.scores[1]).padStart(2, "0")}`, 640, 386, 42, COLORS.text, "center", 8);
  ["PLAY AGAIN", "MENU"].forEach((item, i) => {
    const y = 468 + i * 56;
    const selected = i === game.overIndex;
    label(item, 640, y, 30, selected ? COLORS.text : COLORS.secondary, "center", 10);
    if (selected) {
      label(">", 452, y, 22, COLORS.p1);
      label("<", 820, y, 22, COLORS.p1);
    }
  });
}

function panel(x, y, w, h) {
  ctx.save();
  ctx.fillStyle = "rgba(18,23,34,0.94)";
  ctx.strokeStyle = "rgba(58,231,196,0.13)";
  ctx.lineWidth = 1;
  glow("#02050a", 38);
  roundRectPath(ctx, x, y, w, h, 18);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.stroke();
  ctx.restore();
}

function handlePressed() {
  const up = pressed.has("ArrowUp") || pressed.has("KeyW");
  const down = pressed.has("ArrowDown") || pressed.has("KeyS");
  const confirm = pressed.has("Enter") || pressed.has("Space");
  const back = pressed.has("Escape");
  const pause = pressed.has("KeyP") || pressed.has("Escape");
  unlockAudio();

  if (game.state === "title") {
    if (up) game.menuIndex = (game.menuIndex + 3) % 4;
    if (down) game.menuIndex = (game.menuIndex + 1) % 4;
    if (confirm) game.menuIndex < 3 ? startMatch(MODES[game.menuIndex]) : (game.state = "how");
  } else if (game.state === "how") {
    if (back || confirm) game.state = "title";
  } else if (game.state === "match") {
    if (pause) {
      game.state = "paused";
      game.pauseIndex = 0;
    }
  } else if (game.state === "paused") {
    if (up) game.pauseIndex = (game.pauseIndex + 2) % 3;
    if (down) game.pauseIndex = (game.pauseIndex + 1) % 3;
    if (back) game.state = "match";
    if (confirm) {
      if (game.pauseIndex === 0) game.state = "match";
      if (game.pauseIndex === 1) startMatch(game.mode);
      if (game.pauseIndex === 2) game.state = "title";
    }
  } else if (game.state === "over") {
    if (up || down) game.overIndex = 1 - game.overIndex;
    if (back) game.state = "title";
    if (confirm) game.overIndex === 0 ? startMatch(game.mode) : (game.state = "title");
  }
  pressed.clear();
}

function loop(now) {
  const elapsed = Math.min(0.05, (now - last) / 1000);
  last = now;
  acc += elapsed;
  handlePressed();
  while (acc >= DT) {
    tick(DT);
    acc -= DT;
  }
  render();
  requestAnimationFrame(loop);
}

function unlockAudio() {
  if (audio || muted) return;
  try {
    audio = new AudioContext();
  } catch {
    muted = true;
  }
}

function beep(kind) {
  if (!audio || muted) return;
  const o = audio.createOscillator();
  const g = audio.createGain();
  const freq = kind === "paddle" ? 440 : kind === "score" ? 150 : 260;
  o.frequency.value = freq;
  o.type = "triangle";
  g.gain.setValueAtTime(0.035, audio.currentTime);
  g.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + 0.08);
  o.connect(g);
  g.connect(audio.destination);
  o.start();
  o.stop(audio.currentTime + 0.09);
}

addEventListener("keydown", (event) => {
  if (["ArrowUp", "ArrowDown", "Space"].includes(event.code)) event.preventDefault();
  if (!keys.has(event.code)) pressed.add(event.code);
  keys.add(event.code);
});

addEventListener("keyup", (event) => {
  keys.delete(event.code);
});

window.caromDebug = {
  start(mode = "solo") {
    startMatch(MODES.find((m) => m.id === mode) || MODES[0]);
  },
  gameplay() {
    startMatch(MODES[0]);
    game.scores = [7, 5];
    game.countdown = 0;
    game.p1.y = 300;
    game.p2.y = 420;
    game.ball = { x: 712, y: 330, vx: 720, vy: -150, speed: 735, spin: -720 };
    game.trail = [
      { x: 590, y: 436, age: 0.15 },
      { x: 608, y: 410, age: 0.13 },
      { x: 630, y: 384, age: 0.10 },
      { x: 658, y: 360, age: 0.07 },
      { x: 688, y: 342, age: 0.04 },
      { x: 708, y: 332, age: 0.01 },
    ];
  },
  over() {
    startMatch(MODES[0]);
    game.scores = [11, 7];
    game.winner = 0;
    game.state = "over";
  },
  state: game,
};

requestAnimationFrame(loop);
