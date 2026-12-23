'use client';

import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { RotateCcw } from 'lucide-react';
import { fmtDateTime } from '@/lib/periods';
import { Empty, PageHeader, Tabs, api, smBtn, useUrlState } from '@/components/ui/admin-kit';
import { useAsk } from '@/components/ui/ask-dialog';

export type TrashItem = { id: number; title: string; detail: string; deletedAt: string; deletedBy: string | null };
export type TrashGroup = { type: string; label: string; items: TrashItem[] };

// 메뉴별로 무엇이 지워졌는지 보고 되살린다 (2026-12-23 박태진)
export default function TrashClient({ groups }: { groups: TrashGroup[] }) {
  const router = useRouter();
  const { ask, askUi } = useAsk();
  const total = groups.reduce((n, g) => n + g.items.length, 0);
  const first = groups.find((g) => g.items.length)?.type ?? 'all';
  const [tab, setTab] = useUrlState('t', first);
  const shown = tab === 'all' ? groups : groups.filter((g) => g.type === tab);

  const restore = async (g: TrashGroup, it: TrashItem) => {
    const ok = await ask({ title: `${g.label} 「${it.title}」을(를) 되살릴까요?`, body: '지우기 전 상태 그대로 원래 메뉴에 다시 보입니다.', ok: '되살리기' });
    if (ok === null) return;
    try {
      await api(`/api/trash/${g.type}/${it.id}/restore`, 'POST');
      toast.success(`${it.title} 되살렸습니다`);
      router.refresh();
    } catch (err) {
      toast.error((err as Error).message);
    }
  };

  return (
    <>
      <PageHeader title="삭제된 항목" sub={`${total}건 · 지운 것은 실제로 없어지지 않고 여기 모입니다`} />
      <Tabs
        label="메뉴"
        value={tab}
        onChange={setTab}
        options={[{ value: 'all', label: '전체', count: total }, ...groups.map((g) => ({ value: g.type, label: g.label, count: g.items.length }))]}
      />
      {shown.every((g) => !g.items.length) ? (
        <div className="mt-4"><Empty text="삭제된 항목이 없습니다" /></div>
      ) : shown.filter((g) => g.items.length).map((g) => (
        <section key={g.type} className="mt-4">
          {tab === 'all' && <h2 className="mb-1.5 text-sm font-semibold">{g.label} <span className="font-normal text-muted-foreground">{g.items.length}</span></h2>}
          <ul className="divide-y divide-border rounded-md border border-border bg-card">
            {g.items.map((it) => (
              <li key={it.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium">{it.title}</div>
                  <div className="truncate text-xs text-muted-foreground">
                    {[it.detail, `${fmtDateTime(it.deletedAt)} 삭제`, it.deletedBy ? `지운 사람 ${it.deletedBy}` : ''].filter(Boolean).join(' · ')}
                  </div>
                </div>
                <button type="button" onClick={() => void restore(g, it)} className={smBtn}>
                  <RotateCcw className="h-3.5 w-3.5" /> 되살리기
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
      {askUi}
    </>
  );
}
