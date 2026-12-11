import Link from 'next/link';

export default function AdminNotFound() {
  return (
    <main className="py-16 text-center">
      <h1 className="text-xl font-bold">없는 화면이에요</h1>
      <Link href="/lolbugi/admin" className="btn-ghost mt-5 inline-flex">홈으로</Link>
    </main>
  );
}
