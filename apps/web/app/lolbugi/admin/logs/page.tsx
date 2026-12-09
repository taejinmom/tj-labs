import { ScrollText } from 'lucide-react';
import LogsClient from './logs-client';
import { requireSuper } from '@/lib/require-super';

export default async function LogsPage() {
  await requireSuper();
  return (
    <main className="mx-auto max-w-6xl px-6 py-8">
      <div className="mb-6 flex items-center gap-3">
        <ScrollText className="h-6 w-6 text-purple-400" />
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">실시간 로그</h1>
          <p className="mt-1 text-xs text-muted-foreground">
            API 서버 로그 메모리 버퍼 · 최근 1000줄 유지 · SUPER 전용
          </p>
        </div>
      </div>
      <LogsClient />
    </main>
  );
}
