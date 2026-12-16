// 핀볼 물리 — 화면 크기와 무관한 고정 좌표(W×H)에서 계산하고, 그릴 때만 늘리고 줄인다.
// 당첨은 구슬이 실제로 출구를 지난 순서로 정한다 (미리 뽑아 두고 연출만 하지 않는다).
export const W = 400;
export const H = 1300; // 중간 장애물 이후 깔때기까지 아래 공간을 300 더 — 구슬이 더 오래 굴러감
const GRAVITY = 800;
const STEP = 1 / 300;     // 고정 간격 — 프레임이 들쭉날쭉해도 결과가 튀지 않게
const MAX_SPEED = 1000;   // 한 간격에 반지름보다 멀리 못 가게 (벽을 뚫고 나가지 않게)
const BOUNCE = 0.45;
const BALL_BOUNCE = 0.55;
const BUMPER_KICK = 380;
const STUCK_SPEED = 14;
const STUCK_TIME = 2.2;   // 이만큼 거의 안 움직이면 살짝 튕겨 준다 (끼어서 영영 안 나오는 일 방지)
const EXIT_Y = 1255; // H 증가(1000→1300)에 맞춰 +300

export type Seg = { ax: number; ay: number; bx: number; by: number };
export type Circle = { x: number; y: number; r: number; spin?: number };
export type Boost = { x0: number; y0: number; x1: number; y1: number; ax: number; ay: number }; // 지나가면 그 방향으로 가속
export type Spinner = { cx: number; cy: number; len: number; speed: number; angle: number; thick: number };
export type Marble = { x: number; y: number; vx: number; vy: number; owner: number; done: boolean; still: number };

export type Board = { segs: Seg[]; pegs: Circle[]; bumpers: Circle[]; disks: Circle[]; spinners: Spinner[]; boosts: Boost[]; exitY: number };

// 맵 — 벽·출발 턱·깔때기(출구)는 같고 가운데 장애물만 다르다
export const MAPS = [
  { id: 'windmill', label: '풍차' },
  { id: 'zigzag', label: '지그재그' },
  { id: 'forest', label: '핀 숲' },
] as const;
export type MapId = (typeof MAPS)[number]['id'];

function frame(): Seg[] {
  // 깔때기와 출구는 H 증가(1000→1300)에 맞춰 +300 shift — 중간 장애물 이후 긴 낙하 구간이 생긴다
  return [
    { ax: 0, ay: -400, bx: 0, by: 1120 },         // 왼쪽 벽 (위로 넉넉히 — 튀어 올라도 안 빠지게)
    { ax: W, ay: -400, bx: W, by: 1120 },         // 오른쪽 벽
    { ax: 0, ay: 175, bx: 55, by: 205 },          // 벽에 붙어 내려가지 않게 안쪽으로 밀어 주는 턱
    { ax: W, ay: 175, bx: W - 55, by: 205 },
    { ax: 0, ay: 1120, bx: 182, by: 1225 },       // 깔때기 — 출구 하나로 모아 한 줄로 나오게
    { ax: W, ay: 1120, bx: 218, by: 1225 },
    { ax: 182, ay: 1225, bx: 182, by: 1270 },
    { ax: 218, ay: 1225, bx: 218, by: 1270 },
  ];
}

export function makeBoard(map: MapId = 'windmill'): Board {
  if (map === 'zigzag') return zigzag();
  if (map === 'forest') return forest();
  const segs: Seg[] = [
    ...frame(),
    { ax: 0, ay: 505, bx: 160, by: 545 },         // 비스듬한 레일 — 한쪽으로 몰았다가 반대로 넘긴다
    { ax: W, ay: 565, bx: 240, by: 605 },
  ];
  const pegs: Circle[] = [];
  for (let row = 0; row < 4; row++) {
    const y = 235 + row * 36;
    const off = row % 2 ? 21 : 0;
    for (let x = 30 + off; x <= W - 25; x += 42) pegs.push({ x, y, r: 4 });
  }
  const bumpers: Circle[] = [
    { x: 70, y: 430, r: 12 },
    { x: W - 70, y: 430, r: 12 },
    { x: 200, y: 660, r: 14 },
  ];
  // 가운데 풍차 — 십자 막대가 돌면서 몰린 구슬을 좌우로 갈라 놓는다
  const disks: Circle[] = [{ x: 200, y: 430, r: 7 }];
  const spinners: Spinner[] = [
    { cx: 200, cy: 430, len: 96, speed: 1.3, angle: 0, thick: 4 },
    { cx: 200, cy: 430, len: 96, speed: 1.3, angle: Math.PI / 2, thick: 4 },
    { cx: 105, cy: 665, len: 80, speed: 2.2, angle: 0, thick: 4 },
    { cx: W - 105, cy: 665, len: 80, speed: -2.2, angle: Math.PI / 2, thick: 4 },
    { cx: 200, cy: 790, len: 90, speed: 1.6, angle: Math.PI / 4, thick: 4 },
  ];
  const boosts: Boost[] = [
    { x0: 150, y0: 715, x1: 250, y1: 745, ax: 0, ay: 1600 },     // 가운데 아래로 가속
    { x0: 8, y0: 700, x1: 60, y1: 760, ax: 1400, ay: -300 },     // 벽 쪽 구슬을 안으로
    { x0: W - 60, y0: 700, x1: W - 8, y1: 760, ax: -1400, ay: -300 },
  ];
  return { segs, pegs, bumpers, disks, spinners, boosts, exitY: EXIT_Y };
}

/** 지그재그 — 좌우 비탈을 번갈아 타고 내려온다. 비탈 끝 핀에 튀어 순위가 자주 뒤집힌다 (범퍼를 두면 아래 비탈과 사이에 갇혀 계속 튄다) */
function zigzag(): Board {
  const segs = frame();
  const bumpers: Circle[] = [];
  const pegs: Circle[] = [];
  for (let k = 0; k < 5; k++) {
    const y = 250 + k * 110;
    if (k % 2 === 0) { segs.push({ ax: 0, ay: y, bx: 265, by: y + 70 }); pegs.push({ x: 300, y: y + 88, r: 6 }); }
    else { segs.push({ ax: W, ay: y, bx: W - 265, by: y + 70 }); pegs.push({ x: W - 300, y: y + 88, r: 6 }); }
  }
  for (let x = 40; x <= W - 40; x += 40) pegs.push({ x, y: 225, r: 4 });
  bumpers.push({ x: 200, y: 770, r: 10 });
  const spinners: Spinner[] = [
    { cx: 120, cy: 795, len: 70, speed: 2.4, angle: 0, thick: 4 },
    { cx: W - 120, cy: 795, len: 70, speed: -2.4, angle: Math.PI / 2, thick: 4 },
  ];
  const boosts: Boost[] = [{ x0: 160, y0: 790, x1: 240, y1: 815, ax: 0, ay: 1400 }];
  return { segs, pegs, bumpers, disks: [], spinners, boosts, exitY: EXIT_Y };
}

/** 핀 숲 — 촘촘한 핀 사이를 튕기며 내려간다 (운이 크게 작용) */
function forest(): Board {
  const segs = frame();
  const pegs: Circle[] = [];
  for (let row = 0; row < 11; row++) {
    const y = 240 + row * 46;
    const off = row % 2 ? 22 : 0;
    for (let x = 26 + off; x <= W - 22; x += 44) pegs.push({ x, y, r: 4.5 });
  }
  const bumpers: Circle[] = [
    { x: 110, y: 400, r: 11 }, { x: W - 110, y: 400, r: 11 },
    { x: 200, y: 560, r: 12 },
    { x: 90, y: 700, r: 11 }, { x: W - 90, y: 700, r: 11 },
  ];
  const spinners: Spinner[] = [{ cx: 200, cy: 790, len: 100, speed: 1.8, angle: 0, thick: 4 }];
  return { segs, pegs, bumpers, disks: [], spinners, boosts: [], exitY: EXIT_Y };
}

/** 구슬 수에 맞춘 반지름 — 적으면 크게(이름 글자가 보이게), 많으면 작게 */
export function radiusFor(count: number) {
  return count <= 40 ? 9 : count <= 120 ? 7 : 6;
}

/** owners[i] = i 번째 구슬의 주인. 순서를 섞어 위쪽 출발 칸에 채운다 */
export function spawn(owners: number[], r: number): Marble[] {
  const order = [...owners];
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  const gap = r * 2 + 1.5;
  const cols = Math.max(1, Math.floor((W - 24) / gap));
  const left = (W - (cols - 1) * gap) / 2;
  return order.map((owner, i) => ({
    x: left + (i % cols) * gap + (Math.random() - 0.5) * 1.5,
    y: 14 + Math.floor(i / cols) * gap,
    vx: (Math.random() - 0.5) * 60,
    vy: Math.random() * 30,
    owner, done: false, still: 0,
  }));
}

export class Sim {
  time = 0;
  arrivals: number[] = []; // 도착한 구슬의 주인 (도착 순서대로)
  private grid: number[][] = [];
  private cell: number;
  private cols: number;
  private rows: number;

  constructor(public board: Board, public marbles: Marble[], public r: number) {
    this.cell = r * 2;
    this.cols = Math.ceil(W / this.cell) + 2;
    this.rows = Math.ceil((H + 400) / this.cell) + 2;
  }

  get left() { return this.marbles.length - this.arrivals.length; }

  /** seconds 만큼 진행. 새로 도착한 구슬 수를 돌려준다 */
  advance(seconds: number): number {
    const before = this.arrivals.length;
    const n = Math.min(Math.round(seconds / STEP), 120);
    for (let i = 0; i < n; i++) this.step(STEP);
    return this.arrivals.length - before;
  }

  private step(dt: number) {
    this.time += dt;
    for (const s of this.board.spinners) s.angle += s.speed * dt;
    const { r } = this;
    for (const m of this.marbles) {
      if (m.done) continue;
      m.vy += GRAVITY * dt;
      for (const b of this.board.boosts) {
        if (m.x >= b.x0 && m.x <= b.x1 && m.y >= b.y0 && m.y <= b.y1) { m.vx += b.ax * dt; m.vy += b.ay * dt; }
      }
      const sp = Math.hypot(m.vx, m.vy);
      if (sp > MAX_SPEED) { m.vx *= MAX_SPEED / sp; m.vy *= MAX_SPEED / sp; }
      m.x += m.vx * dt;
      m.y += m.vy * dt;
    }
    this.collideBalls();
    for (const m of this.marbles) {
      if (m.done) continue;
      for (const s of this.board.segs) hitSeg(m, s.ax, s.ay, s.bx, s.by, r, 0, 0, 0);
      for (const p of this.board.pegs) hitCircle(m, p, r, 0);
      for (const b of this.board.bumpers) hitCircle(m, b, r, BUMPER_KICK);
      for (const d of this.board.disks) hitCircle(m, d, r, 0);
      for (const s of this.board.spinners) {
        const hx = Math.cos(s.angle) * s.len / 2, hy = Math.sin(s.angle) * s.len / 2;
        hitSeg(m, s.cx - hx, s.cy - hy, s.cx + hx, s.cy + hy, r + s.thick, s.speed, s.cx, s.cy);
      }
      // 판 밖으로 나간 구슬은 위로 다시 (계산 오차 대비 — 보통은 일어나지 않음)
      if (m.x < -30 || m.x > W + 30 || m.y < -380) { m.x = W / 2 + (Math.random() - 0.5) * 100; m.y = 20; m.vx = 0; m.vy = 0; }
      if (Math.hypot(m.vx, m.vy) < STUCK_SPEED) {
        m.still += dt;
        if (m.still > STUCK_TIME) {
          m.vx += (Math.random() - 0.5) * 260;
          m.vy -= 100 + Math.random() * 120;
          m.still = 0;
        }
      } else m.still = 0;
      if (m.y > this.board.exitY) {
        m.done = true;
        this.arrivals.push(m.owner);
      }
    }
  }

  // 구슬끼리 — 칸 나누기로 가까운 것만 비교
  private collideBalls() {
    const { cell, cols, rows, r } = this;
    const total = cols * rows;
    if (this.grid.length !== total) this.grid = Array.from({ length: total }, () => []);
    for (const g of this.grid) g.length = 0;
    const idx = (x: number, y: number) => {
      const cx = Math.min(cols - 1, Math.max(0, Math.floor(x / cell) + 1));
      const cy = Math.min(rows - 1, Math.max(0, Math.floor((y + 400) / cell) + 1));
      return [cx, cy] as const;
    };
    this.marbles.forEach((m, i) => {
      if (m.done) return;
      const [cx, cy] = idx(m.x, m.y);
      this.grid[cy * cols + cx].push(i);
    });
    const d2max = (2 * r) ** 2;
    this.marbles.forEach((a, i) => {
      if (a.done) return;
      const [cx, cy] = idx(a.x, a.y);
      for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
        const x = cx + ox, y = cy + oy;
        if (x < 0 || y < 0 || x >= cols || y >= rows) continue;
        for (const j of this.grid[y * cols + x]) {
          if (j <= i) continue;
          const b = this.marbles[j];
          const dx = b.x - a.x, dy = b.y - a.y;
          const d2 = dx * dx + dy * dy;
          if (d2 >= d2max || d2 === 0) continue;
          const d = Math.sqrt(d2), nx = dx / d, ny = dy / d;
          const push = (2 * r - d) / 2;
          a.x -= nx * push; a.y -= ny * push;
          b.x += nx * push; b.y += ny * push;
          const vn = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
          if (vn < 0) {
            const j2 = (-(1 + BALL_BOUNCE) * vn) / 2;
            a.vx -= j2 * nx; a.vy -= j2 * ny;
            b.vx += j2 * nx; b.vy += j2 * ny;
          }
        }
      }
    });
  }
}

/** 선분과 부딪힘. 돌아가는 막대는 닿은 자리의 막대 속도를 빼고 튕긴다 (그래야 막대가 구슬을 쳐 낸다) */
function hitSeg(m: Marble, ax: number, ay: number, bx: number, by: number, rad: number, spin: number, cx: number, cy: number) {
  const ex = bx - ax, ey = by - ay;
  const len2 = ex * ex + ey * ey;
  const t = len2 ? Math.max(0, Math.min(1, ((m.x - ax) * ex + (m.y - ay) * ey) / len2)) : 0;
  const px = ax + ex * t, py = ay + ey * t;
  let dx = m.x - px, dy = m.y - py;
  let d = Math.hypot(dx, dy);
  if (d >= rad) return;
  if (d === 0) { dx = -ey; dy = ex; d = Math.hypot(dx, dy) || 1; }
  const nx = dx / d, ny = dy / d;
  m.x = px + nx * rad;
  m.y = py + ny * rad;
  const sx = spin ? -spin * (py - cy) : 0, sy = spin ? spin * (px - cx) : 0;
  let rx = m.vx - sx, ry = m.vy - sy;
  const vn = rx * nx + ry * ny;
  if (vn < 0) {
    rx -= (1 + BOUNCE) * vn * nx;
    ry -= (1 + BOUNCE) * vn * ny;
    rx *= 0.995; ry *= 0.995;
  }
  m.vx = rx + sx; m.vy = ry + sy;
}

function hitCircle(m: Marble, c: Circle, r: number, kick: number) {
  const dx = m.x - c.x, dy = m.y - c.y;
  const rad = r + c.r;
  const d2 = dx * dx + dy * dy;
  if (d2 >= rad * rad) return;
  const d = Math.sqrt(d2) || 0.001;
  const nx = d2 ? dx / d : 0, ny = d2 ? dy / d : -1;
  m.x = c.x + nx * rad;
  m.y = c.y + ny * rad;
  // 도는 원판은 닿은 자리의 표면 속도를 빼고 튕긴다
  const w = c.spin ?? 0;
  const sx = -w * (m.y - c.y), sy = w * (m.x - c.x);
  let rx = m.vx - sx, ry = m.vy - sy;
  const vn = rx * nx + ry * ny;
  if (vn < 0) {
    rx -= (1 + BOUNCE) * vn * nx; ry -= (1 + BOUNCE) * vn * ny;
    if (w) { rx *= 0.9; ry *= 0.9; } // 마찰로 표면 방향 속도를 따라가게
  }
  m.vx = rx + sx; m.vy = ry + sy;
  if (kick) {
    // 범퍼는 들어온 힘과 상관없이 일정하게 밀어낸다
    const out = m.vx * nx + m.vy * ny;
    if (out < kick) { m.vx += (kick - out) * nx; m.vy += (kick - out) * ny; }
  }
}

/** 사람마다 다른 색 — 황금각으로 색상을 벌려 이웃끼리 비슷하지 않게 */
export function colorOf(i: number) {
  const hue = (i * 137.508 + 20) % 360;
  const light = i % 3 === 0 ? 62 : i % 3 === 1 ? 54 : 70;
  return `hsl(${hue.toFixed(0)} 75% ${light}%)`;
}
