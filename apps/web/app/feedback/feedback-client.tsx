'use client';

import { useEffect, useMemo, useState } from 'react';
import { MessageSquare, Lock, CheckCircle2, Clock, Send } from 'lucide-react';
import { toast } from 'sonner';
import { api, cardBox, Empty, Field, PageHeader } from '@/components/ui/admin-kit';
import { fmtDateTime } from '@/lib/periods';

type Feedback = {
  id: number;
  authorId: number;
  title: string | null;
  body: string;
  status: 'OPEN' | 'ANSWERED' | 'CLOSED';
  reply: string | null;
  replierId: number | null;
  repliedAt: string | null;
  createdAt: string;
  updatedAt: string;
  author: { id: number; username: string; name: string | null };
  replier: { id: number; username: string; name: string | null } | null;
};

const STATUS_LABEL: Record<Feedback['status'], string> = { OPEN: '대기중', ANSWERED: '답변완료', CLOSED: '종료' };
const STATUS_ICON: Record<Feedback['status'], React.ReactNode> = {
  OPEN: <Clock className="h-3.5 w-3.5" />,
  ANSWERED: <CheckCircle2 className="h-3.5 w-3.5" />,
  CLOSED: <Lock className="h-3.5 w-3.5" />,
};

export default function FeedbackClient({ role, meId }: { role: string; meId: number }) {
  const privileged = role === 'SUPER' || role === 'ADMIN';
  const [scope, setScope] = useState<'mine' | 'all'>(privileged ? 'all' : 'mine');
  const [items, setItems] = useState<Feedback[]>([]);
  const [loading, setLoading] = useState(true);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [replyDraft, setReplyDraft] = useState<Record<number, string>>({});
  const [replyBusy, setReplyBusy] = useState<number | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const params = scope === 'mine' ? '?mine=1' : '?mine=0';
      const res = await fetch(`/api/feedback${params}`);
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
      setTitle(''); setBody('');
      load();
    } catch (err) {
      toast.error('등록하지 못했습니다', { description: (err as Error).message });
    } finally {
      setSubmitting(false);
    }
  };

  const submitReply = async (id: number) => {
    const reply = (replyDraft[id] || '').trim();
    if (!reply) { toast.info('답장을 입력해 주세요'); return; }
    setReplyBusy(id);
    try {
      await api(`/api/feedback/${id}/reply`, 'PATCH', { reply });
      toast.success('답장 등록');
      setReplyDraft((p) => ({ ...p, [id]: '' }));
      load();
    } catch (err) {
      toast.error('답장을 등록하지 못했습니다', { description: (err as Error).message });
    } finally {
      setReplyBusy(null);
    }
  };

  const close = async (id: number) => {
    try {
      await api(`/api/feedback/${id}/status`, 'PATCH', { status: 'CLOSED' });
      toast.success('종료 처리됨');
      load();
    } catch (err) {
      toast.error('상태 변경 실패', { description: (err as Error).message });
    }
  };

  const summary = useMemo(() => {
    const open = items.filter((x) => x.status === 'OPEN').length;
    const answered = items.filter((x) => x.status === 'ANSWERED').length;
    return `전체 ${items.length} · 대기 ${open} · 답변 ${answered}`;
  }, [items]);

  return (
    <>
      <PageHeader title="건의사항" sub={summary}>
        {privileged && (
          <div className="inline-flex overflow-hidden rounded-md border border-border text-sm">
            <button type="button" onClick={() => setScope('all')}
              className={`min-h-10 px-3 ${scope === 'all' ? 'bg-accent font-semibold' : 'text-muted-foreground'}`}>전체</button>
            <button type="button" onClick={() => setScope('mine')}
              className={`min-h-10 px-3 border-l border-border ${scope === 'mine' ? 'bg-accent font-semibold' : 'text-muted-foreground'}`}>내가 쓴 것</button>
          </div>
        )}
      </PageHeader>

      {/* 작성 폼 */}
      <form onSubmit={submit} className={`mb-6 ${cardBox}`}>
        <h2 className="text-sm font-semibold">새 건의 작성</h2>
        <p className="mt-1 text-xs text-muted-foreground">
          {privileged ? '관리자 이상은 다른 사람이 쓴 건의도 볼 수 있어요.' : '본인이 쓴 건의만 보입니다. 관리자가 확인하면 답변이 달립니다.'}
        </p>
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
          <button type="submit" disabled={submitting} className="btn-primary min-h-10">
            <Send className="h-4 w-4" />{submitting ? '등록 중...' : '등록'}
          </button>
        </div>
      </form>

      {/* 목록 */}
      {loading ? (
        <div className="text-sm text-muted-foreground">불러오는 중...</div>
      ) : items.length === 0 ? (
        <Empty text={scope === 'mine' ? '아직 작성한 건의가 없습니다' : '등록된 건의가 없습니다'} />
      ) : (
        <ul className="grid gap-3">
          {items.map((it) => (
            <li key={it.id} className={cardBox}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm">
                  <span className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs ${
                    it.status === 'OPEN' ? 'bg-amber-500/15 text-amber-500'
                      : it.status === 'ANSWERED' ? 'bg-emerald-500/15 text-emerald-500'
                      : 'bg-muted text-muted-foreground'}`}>
                    {STATUS_ICON[it.status]}{STATUS_LABEL[it.status]}
                  </span>
                  <span className="font-semibold">{it.title || '(제목 없음)'}</span>
                </div>
                <span className="text-xs text-muted-foreground">
                  {privileged && scope === 'all' && <>{it.author.name || it.author.username} · </>}
                  {fmtDateTime(it.createdAt)}
                </span>
              </div>
              <p className="mt-2 whitespace-pre-wrap text-sm">{it.body}</p>

              {it.reply && (
                <div className="mt-3 rounded-md border border-emerald-500/20 bg-emerald-500/5 p-3">
                  <div className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-emerald-500">
                    <MessageSquare className="h-3.5 w-3.5" /> 답변
                    <span className="font-normal text-muted-foreground">
                      {it.replier ? `· ${it.replier.name || it.replier.username}` : ''} · {fmtDateTime(it.repliedAt)}
                    </span>
                  </div>
                  <p className="whitespace-pre-wrap text-sm">{it.reply}</p>
                </div>
              )}

              {privileged && it.status !== 'CLOSED' && (
                <div className="mt-3 flex flex-col gap-2 border-t border-border pt-3">
                  <textarea
                    value={replyDraft[it.id] || ''}
                    onChange={(e) => setReplyDraft((p) => ({ ...p, [it.id]: e.target.value }))}
                    className="form-input min-h-[4rem]" rows={2} maxLength={2000}
                    placeholder={it.reply ? '답장 수정...' : '답장 작성...'}
                  />
                  <div className="flex justify-end gap-2">
                    <button type="button" onClick={() => close(it.id)} className="btn-ghost min-h-9 text-xs">종료 처리</button>
                    <button type="button" disabled={replyBusy === it.id} onClick={() => submitReply(it.id)} className="btn-primary min-h-9 text-xs">
                      {replyBusy === it.id ? '보내는 중...' : (it.reply ? '답장 수정' : '답장 보내기')}
                    </button>
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
