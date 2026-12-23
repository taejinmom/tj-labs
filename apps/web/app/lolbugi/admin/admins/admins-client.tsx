'use client';

import { Fragment, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ChevronDown, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { useTable } from '@/lib/use-table';
import { fmtDateTime } from '@/lib/periods';
import { SortableHeader } from '@/components/sortable-header';
import { DataTableFooter } from '@/components/data-table-footer';
import { SearchBox } from '@/components/search-box';
import {
  Empty, Field, MoreMenu, PageHeader, api, cardBox, listCls, smBtn, tableBox, tableCls,
} from '@/components/ui/admin-kit';
import { useAsk } from '@/components/ui/ask-dialog';
import { PermAccountPanel } from '@/components/perm-account-panel';

export type Admin = {
  id: number;
  username: string;
  email: string | null;
  name: string | null;
  role: string;
  lastLoginAt: string | null;
  memberId: number | null;
  member: { id: number; name: string } | null;
  discordUserId: string | null;
};

type FormState = { username: string; password: string; email: string; name: string; role: string; memberId: string; discordUserId: string };

const EMPTY_FORM: FormState = { username: '', password: '', email: '', name: '', role: 'USER', memberId: '', discordUserId: '' };

const ROLE_KR: Record<string, string> = { SUPER: '최고관리자', ADMIN: '운영자', USER: '일반 사용자' };
function RoleTag({ role }: { role: string }) {
  const tone = role === 'SUPER' ? 'bg-primary/15 text-primary' : role === 'ADMIN' ? 'bg-sky-500/15 text-sky-500' : 'bg-muted text-muted-foreground';
  return <span className={`inline-flex whitespace-nowrap rounded px-1.5 py-0.5 text-xs font-medium ${tone}`}>{ROLE_KR[role] ?? role}</span>;
}

export default function AdminsClient({ admins, meId }: { admins: Admin[]; meId: number }) {
  const router = useRouter();
  const { ask, askUi } = useAsk();
  const [editing, setEditing] = useState<Admin | 'new' | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [busy, setBusy] = useState(false);
  const set = (patch: Partial<FormState>) => setForm((p) => ({ ...p, ...patch }));

  // 권한별로 나눠 보기 — 가입자(USER)가 늘어 한 목록에 섞이면 찾기 어렵다
  const [roleFilter, setRoleFilter] = useState<'ALL' | 'SUPER' | 'ADMIN' | 'USER'>('ALL');
  const shown = roleFilter === 'ALL' ? admins : admins.filter((a) => a.role === roleFilter);
  const t = useTable<Admin>(shown, {
    initialSort: { key: 'id', dir: 'asc' },
    urlKey: 'a',
    searchText: (a) => `${a.username} ${a.name ?? ''} ${a.email ?? ''} ${a.member?.name ?? ''}`,
  });

  // 매핑 가능한 회원 리스트 — 폼 열 때 한 번 로드
  const [members, setMembers] = useState<{ id: number; name: string }[]>([]);
  useEffect(() => {
    fetch('/api/lolbugi/members').then((r) => (r.ok ? r.json() : [])).then((xs: Array<{ id: number; name: string; status: string }>) => {
      setMembers(xs.filter((m) => m.status !== 'LEFT').map((m) => ({ id: m.id, name: m.name })));
    }).catch(() => {});
  }, []);

  const open = (target: Admin | 'new') => {
    setForm(target === 'new' ? EMPTY_FORM : {
      username: target.username, password: '', email: target.email ?? '', name: target.name ?? '', role: target.role,
      memberId: target.memberId != null ? String(target.memberId) : '',
      discordUserId: target.discordUserId ?? '',
    });
    setEditing(target);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    const isNew = editing === 'new';
    const payload: Record<string, unknown> = {};
    if (isNew) {
      Object.assign(payload, {
        username: form.username, password: form.password, email: form.email || undefined, name: form.name || undefined, role: form.role,
      });
    } else {
      if (form.username !== editing.username) payload.username = form.username;
      if (form.email !== (editing.email ?? '')) payload.email = form.email || null;
      if (form.name !== (editing.name ?? '')) payload.name = form.name;
      if (form.role !== editing.role) payload.role = form.role;
      if (form.password) payload.password = form.password;
      const nextMid = form.memberId ? Number(form.memberId) : null;
      if (nextMid !== editing.memberId) payload.memberId = nextMid;
      if ((form.discordUserId || null) !== (editing.discordUserId || null)) payload.discordUserId = form.discordUserId || null;
      if (Object.keys(payload).length === 0) { toast.info('바뀐 것이 없습니다'); return; }
    }
    setBusy(true);
    try {
      await (isNew ? api('/api/admins', 'POST', payload) : api(`/api/admins/${editing.id}`, 'PATCH', payload));
      toast.success(isNew ? `${form.username} 추가됨` : `${form.username} 저장됨`);
      setEditing(null);
      router.refresh();
    } catch (err) {
      toast.error('저장하지 못했습니다', { description: (err as Error).message });
    } finally {
      setBusy(false);
    }
  };

  // 계정 합치기 — 같은 사람의 계정 두 개를 하나로 (2026-12-23 박태진)
  const [mergeInto, setMergeInto] = useState<Admin | null>(null);
  const [mergeFrom, setMergeFrom] = useState('');
  const doMerge = async () => {
    const from = admins.find((x) => String(x.id) === mergeFrom);
    if (!mergeInto || !from) return;
    const ok = await ask({
      title: `${from.username} 을(를) ${mergeInto.username} 에 합칠까요?`,
      body: `${from.username} 의 구글 로그인·디스코드 ID·회원 연결·건의글이 ${mergeInto.username} 로 옮겨지고(비어 있는 칸만), 권한은 높은 쪽을 따릅니다.\n${from.username} 계정은 없어져 더 로그인할 수 없습니다.`,
      ok: '합치기',
      danger: true,
    });
    if (ok === null) return;
    try {
      await api(`/api/admins/${mergeInto.id}/merge`, 'POST', { fromId: from.id });
      toast.success(`${from.username} → ${mergeInto.username} 합쳤습니다`);
      setMergeInto(null);
      router.refresh();
    } catch (err) {
      toast.error((err as Error).message);
    }
  };

  // 회원 연결 추천 — 이름이 같은 회원
  const [suggest, setSuggest] = useState<{ adminId: number; username: string; name: string; memberId: number; memberName: string }[]>([]);
  useEffect(() => {
    fetch('/api/admins/member-suggestions').then((r) => (r.ok ? r.json() : [])).then(setSuggest).catch(() => {});
  }, [admins]);
  const linkMembers = async (items: typeof suggest) => {
    try {
      for (const x of items) await api(`/api/admins/${x.adminId}`, 'PATCH', { memberId: x.memberId });
      toast.success(`${items.length}명 회원 연결`);
      router.refresh();
    } catch (err) {
      toast.error((err as Error).message);
      router.refresh();
    }
  };

  const logoutAll = async (a: Admin) => {
    const self = a.id === meId;
    const ok = await ask({ title: `${a.username} 의 모든 로그인을 끊을까요?`, body: self ? '지금 이 기기도 로그아웃됩니다.' : '그 계정은 모든 기기에서 다시 로그인해야 합니다.', ok: '로그아웃' });
    if (!ok) return;
    try {
      await api(`/api/admins/${a.id}/logout-all`, 'POST');
      toast.success(`${a.username} 의 로그인을 모두 끊었습니다`);
      if (self) window.location.href = '/login';
    } catch (err) {
      toast.error((err as Error).message);
    }
  };

  const remove = async (a: Admin) => {
    const ok = await ask({ title: `${a.username} 계정을 삭제할까요?`, ok: '삭제', danger: true });
    if (ok === null) return;
    try {
      await api(`/api/admins/${a.id}`, 'DELETE');
      toast.success(`${a.username} 삭제됨`);
      router.refresh();
    } catch (err) {
      toast.error('삭제하지 못했습니다', { description: (err as Error).message });
    }
  };

  // 계정별 권한 펼치기 — 어느 권한에 들어 있고 메뉴마다 무엇을 할 수 있는지 (2026-12-23 박태진)
  const [permOpen, setPermOpen] = useState<number | null>(null);
  const permBtn = (a: Admin) => (
    <button type="button" onClick={() => setPermOpen(permOpen === a.id ? null : a.id)} aria-expanded={permOpen === a.id} className={smBtn}>
      권한<ChevronDown className={`h-3.5 w-3.5 transition-transform ${permOpen === a.id ? 'rotate-180' : ''}`} />
    </button>
  );

  const actions = (a: Admin) => (
    <div className="flex justify-end gap-1.5">
      {permBtn(a)}
      <button type="button" onClick={() => open(a)} className={smBtn}>수정</button>
      <MoreMenu label={a.username} items={[{ label: '다른 계정을 여기로 합치기', onClick: () => { setMergeInto(a); setMergeFrom(''); } }, { label: '모든 기기에서 로그아웃', onClick: () => void logoutAll(a) }, ...(a.id !== meId ? [{ label: '삭제', onClick: () => void remove(a), danger: true }] : [])]} />
    </div>
  );
  const name = (a: Admin) => <>{a.username}{a.id === meId && <span className="ml-1 text-xs text-muted-foreground">(나)</span>}</>;

  return (
    <>
      <PageHeader title="계정 · 권한" sub={`${admins.length}명 · 최고관리자 ${admins.filter((a) => a.role === 'SUPER').length} · 운영자 ${admins.filter((a) => a.role === 'ADMIN').length} · 일반 ${admins.filter((a) => a.role === 'USER').length}`}>
        <button type="button" onClick={() => open('new')} className="btn-primary min-h-10"><Plus className="h-4 w-4" /> 계정 추가</button>
      </PageHeader>

      {suggest.length > 0 && (
        <div className={`mb-4 ${cardBox}`}>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="flex-1 text-sm font-semibold">회원 연결 추천 <span className="font-normal text-muted-foreground">· 계정 이름과 같은 회원이 있어요</span></h2>
            <button type="button" onClick={() => void linkMembers(suggest)} className={`${smBtn} font-semibold`}>모두 연결 ({suggest.length})</button>
          </div>
          <ul className="mt-2 divide-y divide-border text-sm">
            {suggest.map((x) => (
              <li key={x.adminId} className="flex items-center gap-2 py-2">
                <span className="flex-1">{x.username} <span className="text-muted-foreground">→ 회원</span> <b>{x.memberName}</b></span>
                <button type="button" onClick={() => void linkMembers([x])} className={smBtn}>연결</button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {mergeInto && (
        <div className={`mb-4 ${cardBox}`}>
          <h2 className="text-sm font-semibold">계정 합치기 · <b>{mergeInto.username}</b> 로 남기기</h2>
          <p className="mt-1 text-xs text-muted-foreground">같은 사람의 다른 계정을 고르세요. 고른 계정은 없어지고, 그 계정의 구글 로그인·디스코드 ID·회원 연결·건의글이 이 계정으로 옵니다.</p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <select value={mergeFrom} onChange={(e) => setMergeFrom(e.target.value)} className="form-input max-w-xs">
              <option value="">— 없앨 계정 고르기 —</option>
              {admins.filter((x) => x.id !== mergeInto.id && x.id !== meId).map((x) => (
                <option key={x.id} value={x.id}>{x.username}{x.name && x.name !== x.username ? ` (${x.name})` : ''} · {ROLE_KR[x.role] ?? x.role}{x.email ? ' · 구글' : ''}</option>
              ))}
            </select>
            <button type="button" disabled={!mergeFrom} onClick={() => void doMerge()} className="btn-primary min-h-10 disabled:opacity-40">합치기</button>
            <button type="button" onClick={() => setMergeInto(null)} className="btn-ghost min-h-10">취소</button>
          </div>
        </div>
      )}

      {editing && (
        <form onSubmit={submit} className={`mb-4 ${cardBox}`}>
          <h2 className="text-sm font-semibold">{editing === 'new' ? '계정 추가' : `계정 수정 · ${editing.username}`}</h2>
          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="아이디 *"><input required minLength={3} value={form.username} onChange={(e) => set({ username: e.target.value })} className="form-input" autoComplete="off" /></Field>
            <Field label={editing === 'new' ? '비밀번호 * (4자 이상)' : '새 비밀번호 (바꿀 때만)'}>
              <input type="password" required={editing === 'new'} minLength={4} value={form.password} onChange={(e) => set({ password: e.target.value })} className="form-input" autoComplete="new-password" />
            </Field>
            <Field label="이름"><input value={form.name} onChange={(e) => set({ name: e.target.value })} className="form-input" /></Field>
            <Field label="Google 이메일"><input type="email" value={form.email} onChange={(e) => set({ email: e.target.value })} className="form-input" /></Field>
            <Field label="권한">
              <select value={form.role} onChange={(e) => set({ role: e.target.value })} className="form-input">
                <option value="USER">일반 사용자 (USER · 보기 전용)</option>
                <option value="ADMIN">운영자 (ADMIN)</option>
                <option value="SUPER">최고관리자 (SUPER)</option>
              </select>
            </Field>
            <Field label="운영 회원 매핑">
              <select value={form.memberId} onChange={(e) => set({ memberId: e.target.value })} className="form-input">
                <option value="">— 매핑 안 함 —</option>
                {/* 현재 매핑된 회원은 리스트에 없어도 유지해서 보이게 */}
                {editing !== 'new' && editing.member && !members.some((m) => m.id === editing.member!.id) && (
                  <option value={editing.member.id}>{editing.member.name} (현재)</option>
                )}
                {members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
              </select>
            </Field>
            <Field label="디스코드 사용자 ID (알림 DM 받기)">
              <input value={form.discordUserId} onChange={(e) => set({ discordUserId: e.target.value })} placeholder="예: 123456789012345678" className="form-input font-mono" />
            </Field>
          </div>
          <div className="mt-4 flex gap-2">
            <button type="submit" disabled={busy} className="btn-primary min-h-10">{busy ? '저장 중...' : editing === 'new' ? '계정 추가' : '저장'}</button>
            <button type="button" onClick={() => setEditing(null)} className="btn-ghost min-h-10">취소</button>
          </div>
        </form>
      )}

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="inline-flex overflow-hidden rounded-md border border-border text-sm">
          {(['ALL', 'USER', 'ADMIN', 'SUPER'] as const).map((r, i) => (
            <button key={r} type="button" onClick={() => setRoleFilter(r)} aria-pressed={roleFilter === r}
              className={`min-h-10 px-3 ${i ? 'border-l border-border' : ''} ${roleFilter === r ? 'bg-accent font-semibold' : 'text-muted-foreground'}`}>
              {r === 'ALL' ? '전체' : ROLE_KR[r]}
            </button>
          ))}
        </div>
        <SearchBox value={t.query} onChange={t.setQuery} placeholder="아이디 · 이름 · 회원 검색" count={t.totalItems} className="w-full sm:w-72" />
      </div>

      {t.totalItems === 0 ? (
        <Empty text="검색 결과가 없습니다"><button type="button" className="btn-ghost min-h-10" onClick={() => t.setQuery('')}>전체 보기</button></Empty>
      ) : (
        <>
          <div className={tableBox}>
            <table className={tableCls}>
              <thead>
                <tr>
                  <SortableHeader<Admin> sortKey="username" currentSort={t.sort} onSort={t.toggleSort}>아이디</SortableHeader>
                  <SortableHeader<Admin> sortKey="name" currentSort={t.sort} onSort={t.toggleSort}>이름</SortableHeader>
                  <SortableHeader<Admin> sortKey="email" currentSort={t.sort} onSort={t.toggleSort}>Google 이메일</SortableHeader>
                  <SortableHeader<Admin> sortKey="role" currentSort={t.sort} onSort={t.toggleSort}>권한</SortableHeader>
                  <th>매핑 회원</th>
                  <SortableHeader<Admin> sortKey="lastLoginAt" currentSort={t.sort} onSort={t.toggleSort}>마지막 로그인</SortableHeader>
                  <th />
                </tr>
              </thead>
              <tbody>
                {t.data.map((a) => (
                  <Fragment key={a.id}>
                  <tr>
                    <td className="font-medium">{name(a)}</td>
                    <td>{a.name || '-'}</td>
                    <td className="text-muted-foreground">{a.email || '-'}</td>
                    <td><RoleTag role={a.role} /></td>
                    <td className="text-muted-foreground">{a.member?.name ?? '-'}</td>
                    <td className="tabular-nums text-muted-foreground">{fmtDateTime(a.lastLoginAt)}</td>
                    <td className="w-48">{actions(a)}</td>
                  </tr>
                  {permOpen === a.id && (
                    <tr className="hover:!bg-transparent">
                      <td colSpan={7}><PermAccountPanel adminId={a.id} role={a.role} /></td>
                    </tr>
                  )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
          <ul className={listCls}>
            {t.data.map((a) => (
              <li key={a.id} className="px-3 py-2.5">
                <div className="flex items-center gap-2">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="truncate font-medium">{name(a)}</span><RoleTag role={a.role} />
                  </div>
                  <div className="truncate text-xs text-muted-foreground">{[a.name, a.email].filter(Boolean).join(' · ') || '-'}</div>
                  <div className="text-xs tabular-nums text-muted-foreground">로그인 {fmtDateTime(a.lastLoginAt)}</div>
                </div>
                {actions(a)}
                </div>
                {permOpen === a.id && <div className="mt-2"><PermAccountPanel adminId={a.id} role={a.role} /></div>}
              </li>
            ))}
          </ul>
          <DataTableFooter {...t} />
        </>
      )}
      {askUi}
    </>
  );
}
