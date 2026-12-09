import { ClipboardList } from 'lucide-react';
import AuditClient from './audit-client';
import { requireSuper } from '@/lib/require-super';

export default async function AuditPage() {
  await requireSuper();
  return (
    <main className="mx-auto max-w-6xl px-6 py-8">
      <div className="mb-6 flex items-center gap-3">
        <ClipboardList className="h-6 w-6 text-violet-400" />
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">활동 기록</h1>
          <p className="mt-1 text-xs text-muted-foreground">
            누가 언제 무엇을 만들고 수정하고 삭제했는지 · SUPER 전용
          </p>
        </div>
      </div>
      <AuditClient />
    </main>
  );
}
