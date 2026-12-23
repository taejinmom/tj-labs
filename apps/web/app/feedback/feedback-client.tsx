'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { UserChip } from '@/components/user-chip';
import { MessageSquare, CheckCircle2, Clock, Send, Home, Trash2, ChevronDown, PenLine, Search, XCircle } from 'lucide-react';
import { toast } from 'sonner';
import { api, cardBox, Empty, Field, PageHeader } from '@/components/ui/admin-kit';
import { fmtDateTime } from '@/lib/periods';

type Feedback = {
  id: number;
  authorId: number;
  title: string | null;
  body: string;
  status: 'OPEN' | 'REVIEWING' | 'DONE' | 'REJECTED';
  authorUnread: boolean;
  reply: string | null;
  replierId: number | null;
  repliedAt: string | null;
  createdAt: string;
  updatedAt: string;
  author: { id: number; username: string; name: string | null; role: string };
  replier: { id: number; username: string; name: string | null } | null;
};

// 처리 흐름: 접수 → 검토중 → 반영완료 / 반려(사유 필수)
type Status = Feedback['status'];
const STATUS_LABEL: Record<Status, string> = { OPEN: '접수', REVIEWING: '검토중', DONE: '반영완료', REJECTED: '반려' };
const STATUS_ICON: Record<Status, React.ReactNode> = {
  OPEN: <Clock className="h-3.5 w-3.5" />,
  REVIEWING: <Search className="h-3.5 w-3.5" />,
  DONE: <CheckCircle2 className="h-3.5 w-3.5" />,
  REJECTED: <XCircle className="h-3.5 w-3.5" />,
};
const STATUS_TONE: Record<Status, string> = {
  OPEN: 'bg-amber-500/15 text-amber-500',
  REVIEWING: 'bg-sky-500/15 text-sky-400',
  DONE: 'bg-emerald-500/15 text-emerald-500',
  REJECTED: 'bg-red-500/15 text-red-400',
};
const NEXT: Status[] = ['REVIEWING', 'DONE', 'REJECTED'];
const changed = () => window.dispatchEvent(new Event('feedback:changed')); // 위쪽 아이콘 숫자 다시 읽기

// 볼 수 있는 글 — SUPER 전부 · ADMIN 은 USER 글과 내 글 · USER 는 내 글 (서버가 거른다)
export default function FeedbackClient({ role, meId }: { role: string; meId: number }) {
  const privileged = role === 'SUPER' || role === 'ADMIN';
  const [scope, setScope] = useState<'mine' | 'all'>(privileged ? 'all' : 'mine');
  const [items, setItems] = useState<Feedback[]>([]);
  const [loading, setLoading] = useState(true);
  const [writing, setWriting] = useState(false);
  const [open, setOpen] = useState<number | null>(null);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [replyDraft, setReplyDraft] = useState<Record<number, string>>({});
  const [replyBusy, setReplyBusy] = useState<number | null>(null);
  const [confirmDel, setConfirmDel] = useState<number | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/feedback?mine=${scope === 'mine' ? '1' : '0'}`);
      if (!res.ok) throw new Error(`불러오기 실패 (${res.status})`);
      setItems(await res.json());
    } catch (err) {
      toast.error('건의사항을 불러오지 못했습니다', { description: (err as Error).message });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); /* eslint-disable-next-line */ }, [scope]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!body.trim()) { toast.info('내용을 입력해 주세요'); return; }
    setSubmitting(true);
    try {
      await api('/api/feedback', 'POST', { title: title.trim() || undefined, body: body.trim() });
      toast.success('건의사항이 등록되었습니다');
      setTitle(''); setBody(''); setWriting(false);
      load(); changed();
    } catch (err) {
      toast.error('등록하지 못했습니다', { description: (err as Error).message });
    } finally {
      setSubmitting(false);
    }
  };

  const answer = async (it: Feedback, status: Status) => {
    const reply = (replyDraft[it.id] || '').trim();
    if (status === 'REJECTED' && !reply && !it.reply) { toast.info('반려 사유를 적어 주세요'); return; }
    setReplyBusy(it.id);
    try {
      await api(`/api/feedback/${it.id}/answer`, 'PATCH', { status, reply: reply || undefined });
      toast.success(`「${STATUS_LABEL[status]}」(으)로 바꿨어요`);
      setReplyDraft((p) => ({ ...p, [it.id]: '' }));
      load(); changed();
    } catch (err) {
      toast.error('처리하지 못했습니다', { description: (err as Error).message });
    } finally {
      setReplyBusy(null);
    }
  };

  // 내 글의 새 답변을 열어 보면 읽음으로
  const toggle = (it: Feedback) => {
    const next = open === it.id ? null : it.id;
    setOpen(next); setConfirmDel(null);
    if (next && it.authorId === meId && it.authorUnread) {
      void fetch(`/api/feedback/${it.id}/read`, { method: 'PATCH' }).then(() => {
        setItems((l) => l.map((x) => (x.id === it.id ? { ...x, authorUnread: false } : x)));
        changed();
      });
    }
  };

  const remove = async (id: number) => {
    try {
      await api(`/api/feedback/${id}`, 'DELETE');
      toast.success('지웠습니다');
      setOpen(null);
      setConfirmDel(null);
      load();
    } catch (err) {
      toast.error('지우지 못했습니다', { description: (err as Error).message });
    }
  };

  const summary = useMemo(() => {
    const c = (st: Status) => items.filter((x) => x.status === st).length;
    return `전체 ${items.length} · 접수 ${c('OPEN')} · 검토중 ${c('REVIEWING')} · 반영 ${c('DONE')} · 반려 ${c('REJECTED')}`;
  }, [items]);

  const note =
    role === 'SUPER' ? '모든 건의가 보입니다.'
      : role === 'ADMIN' ? '일반 사용자의 건의와 내가 쓴 건의가 보입니다. 내가 쓴 건의는 SUPER 만 볼 수 있어요.'
      : '내가 쓴 건의만 보입니다. 관리자가 확인하면 답변이 달립니다.';

  return (
    <>
      <div className="mb-3 flex items-center justify-between gap-2">
        <Link href="/" className="inline-flex min-h-9 items-center gap-1.5 rounded-md px-2 text-sm text-muted-foreground hover:bg-accent hover:text-foreground">
          <Home className="h-4 w-4" /> 홈으로
        </Link>
        <UserChip />
      </div>

      <PageHeader title="건의사항" sub={summary}>
        <div className="flex flex-wrap gap-2">
          {privileged && (
            <div className="inline-flex overflow-hidden rounded-md border border-border text-sm">
              <button type="button" onClick={() => setScope('all')}
                className={`min-h-10 px-3 ${scope === 'all' ? 'bg-accent font-semibold' : 'text-muted-foreground'}`}>전체</button>
              <button type="button" onClick={() => setScope('mine')}
                className={`min-h-10 border-l border-border px-3 ${scope === 'mine' ? 'bg-accent font-semibold' : 'text-muted-foreground'}`}>내가 쓴 것</button>
            </div>
          )}
          <button type="button" onClick={() => setWriting((v) => !v)} className="btn-primary min-h-10">
            <PenLine className="h-4 w-4" /> 글쓰기
          </button>
        </div>
      </PageHeader>
      <p className="-mt-2 mb-4 text-xs text-muted-foreground">{note}</p>

      {writing && (
        <form onSubmit={submit} className={`mb-6 ${cardBox}`}>
          <h2 className="text-sm font-semibold">새 건의 작성</h2>
          <div className="mt-3 grid gap-3">
            <Field label="제목 (선택)">
              <input value={title} onChange={(e) => setTitle(e.target.value)} className="form-input" placeholder="예: 팀짜기 라인 뱃지 색깔 개선" maxLength={80} />
            </Field>
            <Field label="내용">
              <textarea value={body} onChange={(e) => setBody(e.target.value)} className="form-input min-h-[7rem]" rows={5}
                maxLength={2000} placeholder="바라는 점이나 개선 아이디어, 버그 등을 자유롭게 적어주세요" />
            </Field>
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <button type="button" onClick={() => setWriting(false)} className="btn-ghost min-h-10">취소</button>
            <button type="submit" disabled={submitting} className="btn-primary min-h-10">
              <Send className="h-4 w-4" />{submitting ? '등록 중...' : '등록'}
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <div className="text-sm text-muted-foreground">불러오는 중...</div>
      ) : items.length === 0 ? (
        <Empty text={scope === 'mine' ? '아직 작성한 건의가 없습니다' : '등록된 건의가 없습니다'} />
      ) : (
        <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border">
          {items.map((it, i) => {
            const expanded = open === it.id;
            const mine = it.authorId === meId;
            return (
              <li key={it.id} data-feedback={it.id}>
                <button
                  type="button"
                  onClick={() => toggle(it)}
                  aria-expanded={expanded}
                  className={`flex w-full items-center gap-3 px-3 py-3 text-left text-sm hover:bg-accent/50 ${expanded ? 'bg-accent/40' : ''}`}
                >
                  <span className="w-6 shrink-0 text-right text-xs tabular-nums text-muted-foreground">{items.length - i}</span>
                  <span className={`inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-xs ${STATUS_TONE[it.status]}`}>
                    {STATUS_ICON[it.status]}{STATUS_LABEL[it.status]}
                  </span>
                  <span className="min-w-0 flex-1 truncate font-medium">
                    {mine && it.authorUnread && <span className="mr-1.5 rounded bg-red-500 px-1 py-0.5 text-[10px] font-bold text-white">새 답변</span>}
                    {it.title || it.body.split('\n')[0]}
                  </span>
                  <span className="hidden shrink-0 text-xs text-muted-foreground sm:inline">
                    {it.author.name || it.author.username}{mine ? ' (나)' : ''}
                  </span>
                  <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{fmtDateTime(it.createdAt).slice(0, 10)}</span>
                  <ChevronDown className={`h-4 w-4 shrink-0 text-muted-foreground transition-transform ${expanded ? 'rotate-180' : ''}`} />
                </button>

                {expanded && (
                  <div className="border-t border-border bg-background/40 px-4 py-4">
                    <div className="mb-2 text-xs text-muted-foreground">
                      {it.author.name || it.author.username} · {fmtDateTime(it.createdAt)}
                    </div>
                    {it.title && <div className="mb-1 font-semibold">{it.title}</div>}
                    <p className="whitespace-pre-wrap text-sm">{it.body}</p>

                    {it.reply && (
                      <div className="mt-3 rounded-md border border-emerald-500/20 bg-emerald-500/5 p-3">
                        <div className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-emerald-500">
                          <MessageSquare className="h-3.5 w-3.5" /> {it.status === 'REJECTED' ? '반려 사유' : '답변'}
                          <span className="font-normal text-muted-foreground">
                            {it.replier ? `· ${it.replier.name || it.replier.username}` : ''} · {fmtDateTime(it.repliedAt)}
                          </span>
                        </div>
                        <p className="whitespace-pre-wrap text-sm">{it.reply}</p>
                      </div>
                    )}

                    {privileged && !mine && (
                      <div className="mt-3 flex flex-col gap-2 border-t border-border pt-3">
                        <textarea
                          value={replyDraft[it.id] || ''}
                          onChange={(e) => setReplyDraft((p) => ({ ...p, [it.id]: e.target.value }))}
                          className="form-input min-h-[4rem]" rows={2} maxLength={2000}
                          placeholder={it.reply ? '답변 고치기 (비워 두면 기존 답변 유지)' : '답변 · 반려 사유 (반려할 때는 꼭 적기)'}
                        />
                        <div className="flex flex-wrap items-center justify-end gap-2">
                          <span className="mr-auto text-xs text-muted-foreground">상태 바꾸기 — 쓴 사람에게 알림이 가요</span>
                          {NEXT.map((st) => (
                            <button
                              key={st}
                              type="button"
                              disabled={replyBusy === it.id}
                              onClick={() => answer(it, st)}
                              className={`inline-flex min-h-9 items-center gap-1 rounded-md px-3 text-xs ring-1 ring-inset ${
                                it.status === st ? `${STATUS_TONE[st]} ring-transparent font-semibold` : 'ring-border text-muted-foreground hover:bg-accent hover:text-foreground'}`}
                            >
                              {STATUS_ICON[st]}{STATUS_LABEL[st]}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* 지우기는 쓴 본인만 — 한 번 더 눌러 확인 */}
                    {mine && (
                      <div className="mt-3 flex items-center justify-end gap-2">
                        {confirmDel === it.id ? (
                          <>
                            <span className="text-xs text-muted-foreground">지우면 되돌릴 수 없어요</span>
                            <button type="button" onClick={() => setConfirmDel(null)} className="btn-ghost min-h-9 text-xs">취소</button>
                            <button type="button" onClick={() => remove(it.id)} className="btn-ghost min-h-9 text-xs text-red-500">
                              <Trash2 className="h-3.5 w-3.5" /> 지우기 확인
                            </button>
                          </>
                        ) : (
                          <button type="button" onClick={() => setConfirmDel(it.id)} className="btn-ghost min-h-9 text-xs text-red-500">
                            <Trash2 className="h-3.5 w-3.5" /> 지우기
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
