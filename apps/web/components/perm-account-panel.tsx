'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ACCESS_GROUPS, LEVEL_LABEL, maxLevel, menuLabel, type AccessLevel } from '@/lib/perm-access';

// 계정 · 권한 화면에서 계정 하나가 어느 권한에 들어 있고 메뉴마다 무엇을 할 수 있는지 보여 준다 (2026-12-23 박태진)
type PermGroup = { id: number; name: string; description: string | null; kind: 'ADMIN' | 'USER' | 'TIER' | 'CUSTOM'; memberIds: number[] };
type Permissions = { vis: Record<string, string>; groups: PermGroup[]; grants: Record<string, Record<string, 'READ' | 'WRITE'>> };

// 펼칠 때마다 다시 받지 않게 한 번 받은 것을 같이 쓴다 — 실패하면 다음에 다시 시도
let cache: Promise<Permissions> | null = null;
function loadPermissions(): Promise<Permissions> {
  cache ??= fetch('/api/settings/permissions', { credentials: 'include' }).then((r) => {
    if (!r.ok) throw new Error(`${r.status}`);
    return r.json() as Promise<Permissions>;
  }).catch((e) => { cache = null; throw e; });
  return cache;
}

const KIND_TAG: Record<PermGroup['kind'], string> = { ADMIN: '자동', USER: '자동', TIER: '자동', CUSTOM: '' };
const LEVEL_CLS: Record<AccessLevel, string> = {
  NONE: 'text-muted-foreground',
  READ: 'bg-sky-500/15 text-sky-600 dark:text-sky-400',
  WRITE: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400',
};
const rowLabel = (key: string) => (key.startsWith('area_') ? `${menuLabel(key)} 탭 전체` : menuLabel(key));

export function PermAccountPanel({ adminId, role }: { adminId: number; role: string }) {
  const [data, setData] = useState<Permissions | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (role === 'SUPER') return;
    loadPermissions().then(setData).catch((e: Error) => setError(e.message));
  }, [role]);

  const settingsLink = (
    <Link href="/lolbugi/admin/settings/menus" className="text-xs text-primary underline-offset-4 hover:underline">권한 설정에서 바꾸기</Link>
  );

  if (role === 'SUPER') {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-muted/30 px-3 py-2 text-sm">
        <span>최고관리자 — 전부 쓰기</span>
        {settingsLink}
      </div>
    );
  }
  if (error) return <p className="px-1 py-2 text-sm text-destructive">권한을 불러오지 못했습니다 ({error})</p>;
  if (!data) return <p className="px-1 py-2 text-sm text-muted-foreground">불러오는 중...</p>;

  const mine = data.groups.filter((g) => g.memberIds.includes(adminId));
  // 서버 my-access 와 같은 계산 — 들어 있는 권한 중 가장 높은 것, 메뉴가 꺼져 있으면 없음
  const levelOf = (key: string): AccessLevel => {
    if (data.vis[key] === 'HIDDEN') return 'NONE';
    return mine.reduce<AccessLevel>((lv, g) => maxLevel(lv, data.grants[String(g.id)]?.[key] ?? 'NONE'), 'NONE');
  };

  return (
    <div className="rounded-md border border-border bg-muted/30 p-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs text-muted-foreground">들어 있는 권한</span>
          {mine.length === 0 && <span className="text-xs text-muted-foreground">— 없음</span>}
          {mine.map((g) => (
            <span key={g.id} title={g.description ?? undefined} className="inline-flex items-center gap-1 rounded border border-border bg-background px-1.5 py-0.5 text-xs">
              {g.name}{KIND_TAG[g.kind] && <span className="text-muted-foreground">· {KIND_TAG[g.kind]}</span>}
            </span>
          ))}
        </div>
        {settingsLink}
      </div>
      <div className="mt-3 grid gap-3 sm:grid-cols-3">
        {ACCESS_GROUPS.map((sec) => (
          <div key={sec.label}>
            <div className="mb-1 text-xs font-semibold">{sec.label}</div>
            <ul className="divide-y divide-border rounded border border-border bg-background">
              {sec.keys.map((k) => {
                const lv = levelOf(k);
                return (
                  <li key={k} className="flex items-center justify-between gap-2 px-2 py-1">
                    <span className={k.startsWith('area_') ? 'text-muted-foreground' : ''}>
                      {rowLabel(k)}
                      {data.vis[k] === 'HIDDEN' && <span className="ml-1 text-[10px] text-muted-foreground">(메뉴 꺼짐)</span>}
                    </span>
                    <span className={`rounded px-1.5 py-0.5 text-xs font-medium ${LEVEL_CLS[lv]}`}>{LEVEL_LABEL[lv]}</span>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>
    </div>
  );
}
