export default function HomePage() {
  return (
    <main>
      <h1>tj-labs</h1>
      <p style={{ color: 'var(--muted)' }}>Personal platform</p>

      <h2>Services</h2>
      <div className="card">
        <a href="/lolbugi/admin/members">롤부기 — 회원 관리</a>
        <p style={{ color: 'var(--muted)', marginTop: '0.25rem', fontSize: '0.85rem' }}>
          LoL 소모임 회원/회비/티어 관리
        </p>
      </div>
    </main>
  );
}
