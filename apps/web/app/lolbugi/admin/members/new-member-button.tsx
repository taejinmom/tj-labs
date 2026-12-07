export default function NewMemberButton({ currentUrl }: { currentUrl: string }) {
  return (
    <a
      href={`/lolbugi/admin/members/new?return=${encodeURIComponent(currentUrl)}`}
      className="btn-primary"
    >
      + 신규 추가
    </a>
  );
}
