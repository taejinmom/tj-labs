'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Plus } from 'lucide-react';
import { toast } from 'sonner';
import { useTable } from '@/lib/use-table';
import { fmtDateTime } from '@/lib/periods';
import { SortableHeader } from '@/components/sortable-header';
import { DataTableFooter } from '@/components/data-table-footer';
import { SearchBox } from '@/components/search-box';
import {
  Empty, Field, MoreMenu, PageHeader, Tag, api, cardBox, listCls, smBtn, tableBox, tableCls,
} from '@/components/ui/admin-kit';
import { useAsk } from '@/components/ui/ask-dialog';

export type Admin = {
  id: number;
  username: string;
  email: string | null;
  name: string | null;
  role: string;
  lastLoginAt: string | null;
};

type FormState = { username: string; password: string; email: string; name: string; role: string };

const EMPTY_FORM: FormState = { username: '', password: '', email: '', name: '', role: 'ADMIN' };

export default function AdminsClient({ admins, meId }: { admins: Admin[]; meId: number }) {
  const router = useRouter();
  const { ask, askUi } = useAsk();
  const [editing, setEditing] = useState<Admin | 'new' | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [busy, setBusy] = useState(false);
  const set = (patch: Partial<FormState>) => setForm((p) => ({ ...p, ...patch }));

  const t = useTable<Admin>(admins, {
    initialSort: { key: 'id', dir: 'asc' },
    urlKey: 'a',
    searchText: (a) => `${a.username} ${a.name ?? ''} ${a.email ?? ''}`,
  });

  const open = (target: Admin | 'new') => {
    setForm(target === 'new' ? EMPTY_FORM : {
      username: target.username, password: '', email: target.email ?? '', name: target.name ?? '', role: target.role,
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

  const remove = async (a: Admin) => {
    const ok = await ask({ title: `${a.username} 관리자를 삭제할까요?`, ok: '삭제', danger: true });
    if (ok === null) return;
    try {
      await api(`/api/admins/${a.id}`, 'DELETE');
      toast.success(`${a.username} 삭제됨`);
      router.refresh();
    } catch (err) {
      toast.error('삭제하지 못했습니다', { description: (err as Error).message });
    }
  };

  const actions = (a: Admin) => (
    <div className="flex justify-end gap-1.5">
      <button type="button" onClick={() => open(a)} className={smBtn}>수정</button>
      {a.id !== meId && <MoreMenu label={a.username} items={[{ label: '삭제', onClick: () => void remove(a), danger: true }]} />}
    </div>
  );
  const name = (a: Admin) => <>{a.username}{a.id === meId && <span className="ml-1 text-xs text-muted-foreground">(나)</span>}</>;

  return (
    <>
      <PageHeader title="관리자" sub={`${admins.length}명`}>
        <button type="button" onClick={() => open('new')} className="btn-primary min-h-10"><Plus className="h-4 w-4" /> 관리자 추가</button>
      </PageHeader>

      {editing && (
        <form onSubmit={submit} className={`mb-4 ${cardBox}`}>
          <h2 className="text-sm font-semibold">{editing === 'new' ? '관리자 추가' : `관리자 수정 · ${editing.username}`}</h2>
          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="아이디 *"><input required minLength={3} value={form.username} onChange={(e) => set({ username: e.target.value })} className="form-input" autoComplete="off" /></Field>
            <Field label={editing === 'new' ? '비밀번호 * (4자 이상)' : '새 비밀번호 (바꿀 때만)'}>
              <input type="password" required={editing === 'new'} minLength={4} value={form.password} onChange={(e) => set({ password: e.target.value })} className="form-input" autoComplete="new-password" />
            </Field>
            <Field label="이름"><input value={form.name} onChange={(e) => set({ name: e.target.value })} className="form-input" /></Field>
            <Field label="Google 이메일"><input type="email" value={form.email} onChange={(e) => set({ email: e.target.value })} className="form-input" /></Field>
            <Field label="권한">
              <select value={form.role} onChange={(e) => set({ role: e.target.value })} className="form-input">
                <option value="ADMIN">ADMIN</option>
                <option value="SUPER">SUPER</option>
                <option value="USER">USER (보기 전용)</option>
              </select>
            </Field>
          </div>
          <div className="mt-4 flex gap-2">
            <button type="submit" disabled={busy} className="btn-primary min-h-10">{busy ? '저장 중...' : editing === 'new' ? '관리자 추가' : '저장'}</button>
            <button type="button" onClick={() => setEditing(null)} className="btn-ghost min-h-10">취소</button>
          </div>
        </form>
      )}

      <SearchBox value={t.query} onChange={t.setQuery} placeholder="아이디 · 이름 검색" count={t.totalItems} className="w-full sm:w-72" />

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
                  <SortableHeader<Admin> sortKey="lastLoginAt" currentSort={t.sort} onSort={t.toggleSort}>마지막 로그인</SortableHeader>
                  <th />
                </tr>
              </thead>
              <tbody>
                {t.data.map((a) => (
                  <tr key={a.id}>
                    <td className="font-medium">{name(a)}</td>
                    <td>{a.name || '-'}</td>
                    <td className="text-muted-foreground">{a.email || '-'}</td>
                    <td><Tag>{a.role}</Tag></td>
                    <td className="tabular-nums text-muted-foreground">{fmtDateTime(a.lastLoginAt)}</td>
                    <td className="w-32">{actions(a)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ul className={listCls}>
            {t.data.map((a) => (
              <li key={a.id} className="flex items-center gap-2 px-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="truncate font-medium">{name(a)}</span><Tag>{a.role}</Tag>
                  </div>
                  <div className="truncate text-xs text-muted-foreground">{[a.name, a.email].filter(Boolean).join(' · ') || '-'}</div>
                  <div className="text-xs tabular-nums text-muted-foreground">로그인 {fmtDateTime(a.lastLoginAt)}</div>
                </div>
                {actions(a)}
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
