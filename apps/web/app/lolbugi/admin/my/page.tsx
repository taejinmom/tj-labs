import MyClient from './my-client';

export default function MySettingsPage() {
  return (
    <main className="mx-auto max-w-5xl px-4 py-6">
      <h1 className="text-xl font-semibold tracking-tight">내 설정</h1>
      <p className="mt-1 text-sm text-muted-foreground">나에게만 적용됩니다. 다른 기기에서 로그인해도 그대로 따라옵니다.</p>
      <MyClient />
    </main>
  );
}
