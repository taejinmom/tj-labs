import ScrimNav from './scrim-nav';

export const metadata = { title: '롤부기 내전' };

export default function ScrimLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="scrim-theme">
      <ScrimNav />
      <div className="mx-auto max-w-6xl px-4 pb-16 pt-6 sm:px-6">{children}</div>
    </div>
  );
}
