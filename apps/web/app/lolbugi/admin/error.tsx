'use client';

export default function AdminError({ reset }: { reset: () => void }) {
  return (
    <main className="py-16 text-center">
      <h1 className="text-xl font-bold">불러오지 못했어요</h1>
      <p className="mt-2 text-sm text-muted-foreground">잠시 뒤 다시 시도해 주세요.</p>
      <button type="button" onClick={reset} className="btn-primary mt-5 min-h-10">다시 시도</button>
    </main>
  );
}
