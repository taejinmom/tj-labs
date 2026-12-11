import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-[60vh] max-w-md flex-col items-center justify-center px-4 text-center">
      <p className="text-lg font-semibold">없는 페이지입니다</p>
      <p className="mt-1 text-sm text-muted-foreground">주소가 바뀌었거나 지워졌을 수 있어요.</p>
      <Link href="/" className="mt-4 underline underline-offset-4">처음 화면으로</Link>
    </main>
  );
}
