'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTable } from '@/lib/use-table';
import { SortableHeader } from '@/components/sortable-header';
import { DataTableFooter } from '@/components/data-table-footer';

type Admin = {
  id: number;
  username: string;
  email: string | null;
  name: string | null;
  avatarUrl: string | null;
  role: string;
  createdAt: string;
  lastLoginAt: string | null;
};

const ROLES = [
  { value: 'ADMIN', label: 'ADMIN' },
  { value: 'SUPER', label: 'SUPER' },
];

type Mode = 'closed' | 'create' | 'edit';

type FormState = {
  username: string;
  password: string;
  email: string;
  name: string;
  role: string;
};

const EMPTY_FORM: FormState = { username: '', password: '', email: '', name: '', role: 'ADMIN' };

export default function AdminsClient({
  admins,
  meId,
  meRole,
}: {
  admins: Admin[];
  meId: number | null;
  meRole: string | null;
}) {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>('closed');
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [messageType, setMessageType] = useState<'info' | 'error' | 'success'>('info');

  const reset = () => {
    setForm(EMPTY_FORM);
    setMode('closed');
    setEditingId(null);
    setMessage(null);
  };

  const openCreate = () => {
    setForm(EMPTY_FORM);
    setMode('create');
    setEditingId(null);
    setMessage(null);
  };

  const openEdit = (admin: Admin) => {
    setForm({
      username: admin.username,
      password: '',
      email: admin.email ?? '',
      name: admin.name ?? '',
      role: admin.role,
    });
    setEditingId(admin.id);
    setMode('edit');
    setMessage(null);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setMessage(null);
    try {
      const res = await fetch('/api/admins', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: form.username,
          password: form.password,
          email: form.email || undefined,
          name: form.name || undefined,
          role: form.role,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(Array.isArray(data.message) ? data.message.join(', ') : data.message || res.statusText);
      }
      setMessage(`${form.username} 추가 완료`);
      setMessageType('success');
      reset();
      router.refresh();
    } catch (err) {
      setMessage(`에러: ${(err as Error).message}`);
      setMessageType('error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (editingId === null) return;
    setSubmitting(true);
    setMessage(null);
    try {
      const target = admins.find((a) => a.id === editingId);
      const payload: Record<string, unknown> = {};
      if (target) {
        if (form.username !== target.username) payload.username = form.username;
        if (form.email !== (target.email ?? '')) payload.email = form.email || null;
        if (form.name !== (target.name ?? '')) payload.name = form.name;
        if (form.role !== target.role) payload.role = form.role;
      }
      if (form.password) payload.password = form.password;

      if (Object.keys(payload).length === 0) {
        setMessage('변경 사항 없음');
        setMessageType('info');
        setSubmitting(false);
        return;
      }

      const res = await fetch(`/api/admins/${editingId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(Array.isArray(data.message) ? data.message.join(', ') : data.message || res.statusText);
      }
      setMessage(`수정 완료`);
      setMessageType('success');
      reset();
      router.refresh();
    } catch (err) {
      setMessage(`에러: ${(err as Error).message}`);
      setMessageType('error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (admin: Admin) => {
    if (!confirm(`${admin.username} 관리자를 삭제하시겠어요?`)) return;
    const res = await fetch(`/api/admins/${admin.id}`, { method: 'DELETE' });
    if (res.ok || res.status === 204) {
      router.refresh();
    } else {
      const data = await res.json().catch(() => ({ message: res.statusText }));
      alert(`삭제 실패: ${data.message}`);
    }
  };

  return (
    <>
      <div style={{ marginTop: '1rem' }}>
        {mode === 'closed' && (
          <button type="button" onClick={openCreate} style={btn('primary')}>
            + 관리자 추가
          </button>
        )}
        {mode !== 'closed' && (
          <form onSubmit={mode === 'create' ? handleCreate : handleUpdate} className="card" style={{ margin: 0 }}>
            <h2 style={{ marginTop: 0 }}>{mode === 'create' ? '관리자 추가' : `관리자 수정 — ${form.username}`}</h2>
            <div style={{ display: 'grid', gap: '0.75rem', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))' }}>
              <Field label="아이디 *" value={form.username} onChange={(v) => setForm({ ...form, username: v })} required />
              <Field
                label={mode === 'create' ? '비밀번호 * (4자 이상)' : '새 비밀번호 (변경 시만, 4자 이상)'}
                type="password"
                value={form.password}
                onChange={(v) => setForm({ ...form, password: v })}
                required={mode === 'create'}
              />
              <Field label="Google 이메일 (OAuth용)" type="email" value={form.email} onChange={(v) => setForm({ ...form, email: v })} />
              <Field label="이름" value={form.name} onChange={(v) => setForm({ ...form, name: v })} />
              <SelectField label="역할" value={form.role} onChange={(v) => setForm({ ...form, role: v })} options={ROLES} />
            </div>
            <div style={{ marginTop: '1rem', display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
              <button type="submit" disabled={submitting} style={btn('primary')}>
                {submitting ? '처리 중...' : (mode === 'create' ? '추가' : '수정 저장')}
              </button>
              <button type="button" onClick={reset} style={btn('ghost')}>
                취소
              </button>
              {message && (
                <span style={{ fontSize: '0.85rem', color: messageType === 'error' ? '#f87171' : messageType === 'success' ? '#5eead4' : 'var(--legacy-muted)' }}>
                  {message}
                </span>
              )}
            </div>
          </form>
        )}
      </div>

      <AdminsList
        admins={admins}
        meId={meId}
        onEdit={openEdit}
        onDelete={handleDelete}
      />
    </>
  );
}

function AdminsList({
  admins, meId, onEdit, onDelete,
}: {
  admins: Admin[];
  meId: number | null;
  onEdit: (a: Admin) => void;
  onDelete: (a: Admin) => void;
}) {
  const {
    data, page, setPage, pageSize, setPageSize, sort, toggleSort, totalPages, totalItems,
  } = useTable<Admin>(admins, { initialSort: { key: 'id', dir: 'asc' } });

  if (totalItems === 0) return null;

  return (
    <div style={{ marginTop: '1rem' }}>
        <div style={{ overflowX: 'auto' }}>
          <table>
            <thead>
              <tr>
                <SortableHeader<Admin> sortKey="id" currentSort={sort} onSort={toggleSort}>#</SortableHeader>
                <SortableHeader<Admin> sortKey="username" currentSort={sort} onSort={toggleSort}>아이디</SortableHeader>
                <SortableHeader<Admin> sortKey="email" currentSort={sort} onSort={toggleSort}>Google 이메일</SortableHeader>
                <SortableHeader<Admin> sortKey="name" currentSort={sort} onSort={toggleSort}>이름</SortableHeader>
                <SortableHeader<Admin> sortKey="role" currentSort={sort} onSort={toggleSort}>역할</SortableHeader>
                <SortableHeader<Admin> sortKey="lastLoginAt" currentSort={sort} onSort={toggleSort}>마지막 로그인</SortableHeader>
                <th style={{ textAlign: 'right' }}>작업</th>
              </tr>
            </thead>
            <tbody>
              {data.map((a) => {
                const isMe = meId === a.id;
                return (
                  <tr key={a.id}>
                    <td>{a.id}</td>
                    <td>
                      {a.username}
                      {isMe && (
                        <span style={{ marginLeft: '0.3rem', fontSize: '0.7rem', color: 'var(--legacy-accent)' }}>
                          (나)
                        </span>
                      )}
                    </td>
                    <td style={{ color: 'var(--legacy-muted)', fontSize: '0.85rem' }}>
                      {a.email ?? '-'}
                    </td>
                    <td>{a.name ?? '-'}</td>
                    <td>
                      <RoleBadge role={a.role} />
                    </td>
                    <td style={{ color: 'var(--legacy-muted)', fontSize: '0.85rem' }}>
                      {a.lastLoginAt ? new Date(a.lastLoginAt).toLocaleString('ko-KR') : '-'}
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <div style={{ display: 'flex', gap: '0.4rem', justifyContent: 'flex-end' }}>
                        <button
                          onClick={() => onEdit(a)}
                          style={{ background: 'none', border: 'none', color: 'var(--legacy-accent)', cursor: 'pointer', fontSize: '0.85rem' }}
                        >
                          수정
                        </button>
                        {!isMe && (
                          <button
                            onClick={() => onDelete(a)}
                            style={{ background: 'none', border: 'none', color: '#f87171', cursor: 'pointer', fontSize: '0.85rem' }}
                          >
                            삭제
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <DataTableFooter
          page={page}
          totalPages={totalPages}
          totalItems={totalItems}
          pageSize={pageSize}
          setPage={setPage}
          setPageSize={setPageSize}
        />
    </div>
  );
}

function RoleBadge({ role }: { role: string }) {
  const isSuper = role === 'SUPER';
  return (
    <span
      style={{
        padding: '0.1rem 0.45rem',
        borderRadius: 4,
        fontSize: '0.75rem',
        fontWeight: 600,
        background: isSuper ? 'rgba(94, 234, 212, 0.15)' : 'rgba(147, 197, 253, 0.15)',
        color: isSuper ? 'var(--legacy-accent)' : '#93c5fd',
        border: `1px solid ${isSuper ? 'var(--legacy-accent)' : '#93c5fd55'}`,
      }}
    >
      {role}
    </span>
  );
}

const labelStyle: React.CSSProperties = { color: 'var(--legacy-muted)', fontSize: '0.8rem' };
const inputStyle: React.CSSProperties = {
  padding: '0.45rem 0.6rem',
  background: '#0d0e12',
  color: 'var(--legacy-fg)',
  border: '1px solid var(--legacy-border)',
  borderRadius: '6px',
  fontSize: '0.95rem',
};

function btn(kind: 'primary' | 'ghost'): React.CSSProperties {
  const base = { padding: '0.5rem 1.1rem', border: 'none', borderRadius: '6px', cursor: 'pointer', fontWeight: 600 };
  if (kind === 'primary') return { ...base, background: 'var(--legacy-accent)', color: 'var(--background)' };
  return { ...base, background: 'transparent', color: 'var(--legacy-muted)', border: '1px solid var(--legacy-border)' };
}

function Field({ label, value, onChange, type = 'text', required = false }: { label: string; value: string; onChange: (v: string) => void; type?: string; required?: boolean }) {
  return (
    <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
      <span style={labelStyle}>{label}</span>
      <input type={type} value={value} onChange={(e) => onChange(e.target.value)} required={required} style={inputStyle} />
    </label>
  );
}

function SelectField({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: Array<{ value: string; label: string }> }) {
  return (
    <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
      <span style={labelStyle}>{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)} style={inputStyle}>
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </label>
  );
}
