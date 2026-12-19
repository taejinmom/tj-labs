export const metadata = { title: '건의사항' };

export default function FeedbackLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-3xl px-4 py-6 sm:px-6">{children}</div>
  );
}
