'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Chip, TierChip } from '../scrim/ui';
import { LANE_KR, type Lane } from '../scrim/lineup';
import { makeTeams, resetRosters, roster, setCaptain, type LeagueData, type Player } from './model';
import { useLeague } from './store';

// 리그 화면들이 같이 쓰는 작은 조각

export const laneKr = (lane?: string | null) =>
  (lane ?? '').split(',').map((x) => LANE_KR[x.trim().toUpperCase() as Lane] ?? x.trim()).filter(Boolean).join('·');

export function usePlayers(d: LeagueData | null) {
  const byId = new Map((d?.players ?? []).map((p) => [p.id, p]));
  const teamName = (id: string | null | undefined) => d?.teams.find((t) => t.id === id)?.name ?? '?';
  const playerName = (id: string | null | undefined) => (id ? byId.get(id)?.name ?? '?' : '');
  return { byId, teamName, playerName };
}

export function PlayerLine({ p, price, captain }: { p: Player | undefined; price?: number; captain?: boolean }) {
  if (!p) return null;
  return (
    <div className="flex items-center gap-2 text-sm">
      {captain && <span className="rounded bg-amber-400/15 px-1.5 text-[11px] font-bold text-amber-300">팀장</span>}
      <span className="truncate font-semibold text-white">{p.name}</span>
      {p.lane && <span className="text-xs text-white/45">{laneKr(p.lane)}</span>}
      <span className="ml-auto flex items-center gap-1.5">
        {p.tier && <TierChip tier={p.tier} size="xs" />}
        {price != null && <span className="tabular-nums text-xs text-white/60">{price}P</span>}
      </span>
    </div>
  );
}

/** 리그를 아직 안 골랐을 때 */
export function NeedLeague() {
  const { list, loading } = useLeague();
  if (list === null || loading) return <div className="py-20 text-center text-sm text-white/45">불러오는 중…</div>;
  return (
    <div className="scrim-panel mx-auto max-w-md p-8 text-center">
      <p className="text-sm text-white/70">먼저 리그를 만들어 주세요.</p>
      <Link href="/league" className="scrim-btn mt-4 inline-flex">리그 만들기</Link>
    </div>
  );
}

/** 팀별 명단 카드 */
export function TeamCard({ d, teamId, highlight, extra, onClick, disabled }: {
  d: LeagueData; teamId: string; highlight?: boolean; extra?: React.ReactNode; onClick?: () => void; disabled?: boolean;
}) {
  const { byId } = usePlayers(d);
  const t = d.teams.find((x) => x.id === teamId);
  const ids = roster(d, teamId);
  return (
    <div
      role={onClick ? 'button' : undefined}
      tabIndex={onClick && !disabled ? 0 : undefined}
      onClick={disabled ? undefined : onClick}
      onKeyDown={(e) => { if (onClick && !disabled && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); onClick(); } }}
      className={`scrim-panel p-3 transition ${highlight ? 'ring-2 ring-amber-300/70' : ''} ${onClick && !disabled ? 'cursor-pointer hover:bg-white/[0.06]' : ''} ${disabled ? 'opacity-45' : ''}`}
    >
      <div className="mb-2 flex items-center gap-2">
        <span className="font-bold text-white">{t?.name}</span>
        <span className="text-xs text-white/45">{ids.length}/{d.teamSize}</span>
        <span className="ml-auto">{extra}</span>
      </div>
      <div className="space-y-1">
        {ids.map((pid, i) => (
          <PlayerLine key={pid} p={byId.get(pid)} captain={i === 0 && t?.captain === pid} price={d.prices[pid]} />
        ))}
        {Array.from({ length: Math.max(0, d.teamSize - ids.length) }, (_, i) => (
          <div key={`e${i}`} className="h-5 rounded border border-dashed border-white/10" />
        ))}
      </div>
    </div>
  );
}

/**
 * 경매·드래프트 시작 카드 — 팀장 수를 정하고 팀장을 고른 뒤 「팀장 N명 + 선수 M명 · 총 K명」을 보고 시작한다
 */
export function SetupCard({ d, title, children, onStart, startLabel }: {
  d: LeagueData; title: string; children?: React.ReactNode; onStart: () => void; startLabel: string;
}) {
  const { update } = useLeague();
  const caps = d.teams.filter((t) => t.captain).length;
  const others = d.players.length - caps;
  const need = d.teams.length * d.teamSize;
  const problems = [
    d.teams.length < 2 && '팀장은 2명 이상이어야 합니다',
    caps < d.teams.length && `팀장 ${d.teams.length - caps}명을 더 골라 주세요`,
    d.players.length < need && `팀마다 ${d.teamSize}명을 채우려면 ${need - d.players.length}명이 모자랍니다 (모자란 채로 시작할 수 있음)`,
  ].filter(Boolean) as string[];
  const blocking = d.teams.length < 2 || caps < d.teams.length;

  return (
    <section className="scrim-panel mx-auto max-w-2xl p-5 sm:p-6">
      <h2 className="mb-4 text-lg font-bold text-white">{title}</h2>
      <label className="mb-4 flex items-center gap-3 text-sm text-white/80">
        <span className="w-20 shrink-0">팀장 수</span>
        <input
          type="number" min={2} max={16} value={d.teams.length}
          onChange={(e) => {
            const n = Math.max(2, Math.min(16, Number(e.target.value) || 2));
            update((x) => ({ ...x, teams: makeTeams(x.teams, n) }));
          }}
          className="scrim-input !w-24"
        />
        <span className="text-xs text-white/45">팀 인원 {d.teamSize}명 (팀장 포함)</span>
      </label>
      <div className="mb-4 grid gap-2 sm:grid-cols-2">
        {d.teams.map((t) => (
          <label key={t.id} className="flex items-center gap-2 text-sm">
            <span className="w-16 shrink-0 truncate text-white/70">{t.name}</span>
            <select
              value={t.captain ?? ''}
              onChange={(e) => update((x) => setCaptain(x, t.id, e.target.value || null))}
              className="scrim-input"
            >
              <option value="">팀장 고르기</option>
              {d.players.map((p) => <option key={p.id} value={p.id}>{p.name}{p.tier ? ` · ${p.tier}` : ''}</option>)}
            </select>
          </label>
        ))}
      </div>
      {children}
      <div className="mt-4 flex flex-wrap justify-center gap-2 text-sm">
        <Chip>팀장 <b className="text-white">{caps}</b></Chip>
        <Chip>선수 <b className="text-white">{others}</b></Chip>
        <Chip>필요 <b className="text-white">{need}</b></Chip>
      </div>
      {problems.length > 0 && (
        <ul className="mt-3 space-y-1 text-xs text-amber-300/90">{problems.map((p) => <li key={p}>· {p}</li>)}</ul>
      )}
      {d.players.length === 0 && (
        <p className="mt-3 text-xs text-white/55">선수는 <Link href="/league" className="underline">리그</Link> 화면에서 넣습니다.</p>
      )}
      <button type="button" className="scrim-btn mt-4 w-full" disabled={blocking} onClick={onStart}>{startLabel}</button>
    </section>
  );
}

/** 팀이 이미 짜여 있을 때 — 처음부터 다시 하려면 두 번 누른다 (창 띄우지 않음) */
export function ResetButton({ label = '팀 구성 처음으로' }: { label?: string }) {
  const { update } = useLeague();
  return (
    <ConfirmButton label={label} confirm="한 번 더 누르면 팀장만 남기고 지웁니다" onConfirm={() => update(resetRosters)} />
  );
}

export function ConfirmButton({ label, confirm, onConfirm, className = 'scrim-ghost' }: { label: string; confirm: string; onConfirm: () => void; className?: string }) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const t = setTimeout(() => setArmed(false), 3000);
    return () => clearTimeout(t);
  }, [armed]);
  return (
    <button type="button" className={`${className} ${armed ? '!border-red-400/60 !text-red-300' : ''}`} onClick={() => { if (armed) { setArmed(false); onConfirm(); } else setArmed(true); }}>
      {armed ? confirm : label}
    </button>
  );
}
