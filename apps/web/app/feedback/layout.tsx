import { LayoutTopbar } from '@/components/layout-topbar';

export const metadata = { title: '건의사항' };

// 머리말은 모든 구역 공통, 바탕은 운영 화면과 같게 — 「홈으로」 링크 대신 위 홈 버튼 (2026-12-23 박태진)
export default function FeedbackLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="admin-theme">
      <LayoutTopbar />
      <div className="mx-auto max-w-3xl px-4 py-6 sm:px-6">{children}</div>
    </div>
  );
}
