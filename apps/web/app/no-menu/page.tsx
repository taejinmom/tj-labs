import Link from 'next/link';

// 볼 수 있는 메뉴가 하나도 없는 계정 (USER 에게 아무 메뉴도 안 열어 준 경우)
export default function NoMenuPage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-3 p-6 text-center">
      <h1 className="text-lg font-bold">아직 볼 수 있는 메뉴가 없어요</h1>
      <p className="text-sm text-muted-foreground">관리자에게 메뉴를 열어 달라고 요청해 주세요.</p>
      <Link href="/login" className="text-sm underline">다른 계정으로 로그인</Link>
    </main>
  );
}
