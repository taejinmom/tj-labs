'use client';

import { useEffect, useRef, useState } from 'react';
import { DEFAULT_H, W, Sim, makeBoard, radiusFor, spawn, type Board, type MapId } from './engine';

const SLOW_RATE = 0.6; // 슬로우는 살짝만 (0.3 은 너무 느렸다). 슬로우 시작 Y 는 깔때기 직전으로 맵 길이에 맞춰 동적 계산

export type Kept = { runId: number; racers: Racer[]; map: MapId; sim: Sim; decided: boolean; slow: boolean };

export type Racer = { name: string; color: string; count: number };
// top = 서로 다른 사람 n명이 들어올 때까지 (판은 정하지 않고 화면이 센다)
export type Rule = { kind: 'first' | 'last' | 'nth' | 'top'; n: number };

/** 몇 번째 도착이 당첨인지 (1부터). 구슬 수를 넘으면 마지막으로 */
export const pickAt = (rule: Rule, total: number) =>
  rule.kind === 'top' ? total + 1 : rule.kind === 'first' ? 1 : rule.kind === 'last' ? total : Math.min(Math.max(1, rule.n), total);

/**
 * 핀볼 판 그림 + 계산. runId 가 0 이면 위쪽에 구슬만 줄 세워 보여 주고(대기),
 * 굴리기를 누를 때마다 runId 가 바뀌어 새로 굴린다. 도착·당첨은 부모에 알려 목록을 그리게 한다.
 */
export default function PinballBoard({
  racers, runId, speed, paused, target, onArrive, onDecide, overlay, big = false, keep, map = 'windmill', height = DEFAULT_H,
}: {
  racers: Racer[]; runId: number; speed: number; paused: boolean; target: number;
  onArrive: (arrivals: number[]) => void; onDecide: (owner: number) => void;
  overlay?: React.ReactNode;
  big?: boolean; // 크게 보기 — 화면 높이를 다 쓴다
  map?: MapId;
  height?: number; // 맵 세로 길이 — 참가자·소스에 따라 다름
  keep?: React.MutableRefObject<Kept | null>; // 크게 보기 전환으로 판이 새로 그려져도 굴리던 판을 이어 가게
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const live = useRef({ speed, paused, onArrive, onDecide, target });
  live.current = { speed, paused, onArrive, onDecide, target };
  const scrollRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 300, h: 750, view: 0 });

  // 판 크기: 화면 높이에 맞춰 판 전체가 한눈에 보이게 (휴대폰도 판 안에서 스크롤하지 않게)
  useEffect(() => {
    const fit = () => {
      const box = wrapRef.current;
      if (!box) return;
      if (big) {
        // 크게 보기: 너비를 채우고(최대 720) 판은 세로로 넘친다 — 앞선 구슬을 따라 내려간다
        const w = Math.min(window.innerWidth - 16, 720);
        setSize({ w, h: (w * height) / W, view: window.innerHeight - 64 });
        return;
      }
      // 기본은 작게 보여 준다 — 전체를 보려면 「크게 보기」 토글
      const maxH = 520;
      const w = Math.min(box.clientWidth, (maxH * W) / height, 300);
      setSize({ w, h: (w * height) / W, view: 0 });
    };
    fit();
    const ro = new ResizeObserver(fit);
    if (wrapRef.current) ro.observe(wrapRef.current);
    window.addEventListener('resize', fit);
    return () => { ro.disconnect(); window.removeEventListener('resize', fit); };
  }, [big, height]);

  useEffect(() => {
    const running = runId > 0;
    const old = keep?.current;
    let state: Kept;
    if (running && old && old.runId === runId && old.racers === racers && old.map === map) state = old;
    else {
      const owners = racers.flatMap((r, i) => Array.from({ length: r.count }, () => i));
      const r = radiusFor(owners.length);
      state = { runId, racers, map, sim: new Sim(makeBoard(map, height), spawn(owners, r), r), decided: false, slow: false };
      if (keep) keep.current = running ? state : null;
    }
    const { sim } = state;
    let raf = 0, last = 0;

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      // 탭을 갔다 오면 지난 시간을 한꺼번에 돌리지 않는다
      const dt = last ? Math.min((now - last) / 1000, 0.05) : 0;
      last = now;
      const L = live.current;
      if (running && !L.paused && sim.left > 0) {
        // 대기 중엔 판만 돌린다 (구슬은 줄 선 채로)
        // 당첨이 걸린 구슬이 깔때기에 들어서면 느리게 — 한번 느려지면 당첨이 나올 때까지 그대로 (튕겨 나가도 다시 빨라지지 않게)
        // 깔때기 시작 ≈ exitY - 135 (frame 의 funnelTop)
        const slowFromY = sim.board.exitY - 135;
        if (!state.decided && sim.arrivals.length === L.target - 1 && sim.marbles.some((m) => !m.done && m.y > slowFromY)) state.slow = true;
        const slow = state.slow && !state.decided;
        if (sim.advance(dt * L.speed * (slow ? SLOW_RATE : 1))) {
          L.onArrive([...sim.arrivals]);
          if (!state.decided && sim.arrivals.length >= L.target) {
            state.decided = true;
            L.onDecide(sim.arrivals[L.target - 1]);
          }
        }
      } else if (!running) {
        for (const s of sim.board.spinners) s.angle += s.speed * dt;
      }
      draw(canvasRef.current, sim, racers, running);
      follow(scrollRef.current, sim, running);
    };
    const onVis = () => { last = 0; };
    document.addEventListener('visibilitychange', onVis);
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); document.removeEventListener('visibilitychange', onVis); };
  }, [racers, runId, map]);

  return (
    <div ref={wrapRef} className="relative flex w-full justify-center">
      <div ref={scrollRef} style={size.view ? { height: size.view, overflowY: 'auto', scrollbarWidth: 'none' } : undefined}>
        <canvas
          ref={canvasRef}
          style={{ width: size.w, height: size.h }}
          className="block rounded-2xl bg-gradient-to-b from-[#0d1220] to-[#080a12] ring-1 ring-inset ring-white/10"
          aria-label="핀볼 판"
        />
      </div>
      {overlay}
    </div>
  );
}

/** 크게 보기에서 판이 화면보다 길면, 아직 안 들어간 구슬 중 가장 앞선 구슬이 화면 가운데쯤 오게 부드럽게 따라간다 */
function follow(box: HTMLDivElement | null, sim: Sim, running: boolean) {
  if (!box || box.scrollHeight <= box.clientHeight + 1) return;
  let lead = -1;
  for (const m of sim.marbles) if (!m.done && m.y > lead) lead = m.y;
  const y = running && lead >= 0 ? lead : 0;
  const goal = (y / sim.board.height) * box.scrollHeight - box.clientHeight * 0.55;
  box.scrollTop += (Math.max(0, goal) - box.scrollTop) * 0.12;
}

function draw(cv: HTMLCanvasElement | null, sim: Sim, racers: Racer[], running: boolean) {
  if (!cv) return;
  const ctx = cv.getContext('2d');
  if (!ctx) return;
  const dpr = window.devicePixelRatio || 1;
  const cssW = cv.clientWidth, cssH = cv.clientHeight;
  if (cv.width !== Math.round(cssW * dpr) || cv.height !== Math.round(cssH * dpr)) {
    cv.width = Math.round(cssW * dpr);
    cv.height = Math.round(cssH * dpr);
  }
  const s = (cssW / W) * dpr;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, cv.width, cv.height);
  ctx.setTransform(s, 0, 0, s, 0, 0);
  drawBoard(ctx, sim.board);
  if (!running) {
    // 출발 전엔 구슬 아래에 문을 그려 둔다 — 굴리기를 누르면 열린다
    const gateY = Math.max(...sim.marbles.map((m) => m.y), 20) + sim.r + 4;
    ctx.setLineDash([6, 5]);
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.7)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(6, gateY); ctx.lineTo(W - 6, gateY); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(250, 204, 21, 0.85)';
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'top';
    ctx.fillText('출발', W - 10, gateY + 4);
  }

  // 구슬 — 굴리는 중엔 맨 앞(가장 아래) 구슬에 흰 테두리
  const label = sim.r * (s / dpr) >= 6.5;
  let lead = -1, leadY = -Infinity;
  if (running) sim.marbles.forEach((m, i) => { if (!m.done && m.y > leadY) { leadY = m.y; lead = i; } });
  ctx.font = `bold ${sim.r * 1.15}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  sim.marbles.forEach((m, i) => {
    if (m.done) return;
    ctx.beginPath();
    ctx.arc(m.x, m.y, sim.r, 0, Math.PI * 2);
    ctx.fillStyle = racers[m.owner]?.color ?? '#fff';
    ctx.fill();
    if (i === lead) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke(); }
    if (label) {
      ctx.fillStyle = 'rgba(0,0,0,0.75)';
      ctx.fillText(racers[m.owner]?.name.slice(0, 1) ?? '', m.x, m.y + 0.5);
    }
  });
}

function drawBoard(ctx: CanvasRenderingContext2D, b: Board) {
  // 가속 구간 — 화살표로 방향 표시
  for (const z of b.boosts) {
    ctx.fillStyle = 'rgba(52, 211, 153, 0.08)';
    ctx.fillRect(z.x0, z.y0, z.x1 - z.x0, z.y1 - z.y0);
    const len = Math.hypot(z.ax, z.ay) || 1;
    const ux = z.ax / len, uy = z.ay / len;
    const cx = (z.x0 + z.x1) / 2, cy = (z.y0 + z.y1) / 2;
    ctx.strokeStyle = 'rgba(52, 211, 153, 0.75)';
    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
    for (const k of [-1, 1]) {
      const ox = -uy * k * 9, oy = ux * k * 9; // 화살표 두 개를 나란히
      const tx = cx + ox + ux * 8, ty = cy + oy + uy * 8;
      ctx.beginPath();
      ctx.moveTo(cx + ox - ux * 8, cy + oy - uy * 8); ctx.lineTo(tx, ty);
      ctx.moveTo(tx, ty); ctx.lineTo(tx - ux * 6 - uy * 5, ty - uy * 6 + ux * 5);
      ctx.moveTo(tx, ty); ctx.lineTo(tx - ux * 6 + uy * 5, ty - uy * 6 - ux * 5);
      ctx.stroke();
    }
  }
  // 출구
  ctx.fillStyle = 'rgba(250, 204, 21, 0.25)';
  ctx.fillRect(182, b.exitY - 3, 36, 6);
  // 벽·레일
  ctx.strokeStyle = 'rgba(255,255,255,0.4)';
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (const g of b.segs) { ctx.moveTo(g.ax, Math.max(g.ay, 0)); ctx.lineTo(g.bx, g.by); }
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.45)';
  for (const p of b.pegs) { ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill(); }
  for (const bp of b.bumpers) {
    ctx.beginPath(); ctx.arc(bp.x, bp.y, bp.r, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(244, 114, 182, 0.25)'; ctx.fill();
    ctx.strokeStyle = 'rgba(244, 114, 182, 0.85)'; ctx.lineWidth = 2; ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(125, 211, 252, 0.85)';
  ctx.lineWidth = 8;
  for (const p of b.spinners) {
    const hx = Math.cos(p.angle) * p.len / 2, hy = Math.sin(p.angle) * p.len / 2;
    ctx.beginPath(); ctx.moveTo(p.cx - hx, p.cy - hy); ctx.lineTo(p.cx + hx, p.cy + hy); ctx.stroke();
  }
  // 풍차 축
  ctx.fillStyle = 'rgba(125, 211, 252, 1)';
  for (const d of b.disks) { ctx.beginPath(); ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2); ctx.fill(); }
  // 점프패드 — 네온 노랑 바 + 위쪽 작은 화살표
  for (const jp of b.jumpPads) {
    ctx.fillStyle = 'rgba(250, 204, 21, 0.9)';
    ctx.fillRect(jp.x, jp.y, jp.w, 5);
    ctx.fillStyle = 'rgba(250, 204, 21, 0.25)';
    ctx.fillRect(jp.x, jp.y - 4, jp.w, 4);
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.9)';
    ctx.lineWidth = 2;
    const cx = jp.x + jp.w / 2;
    ctx.beginPath();
    ctx.moveTo(cx, jp.y - 14); ctx.lineTo(cx - 6, jp.y - 6);
    ctx.moveTo(cx, jp.y - 14); ctx.lineTo(cx + 6, jp.y - 6);
    ctx.stroke();
  }
}
