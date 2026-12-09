import ScrimNav from './scrim-nav';

export const metadata = { title: '롤부기 내전' };

export default function ScrimLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <ScrimNav />
      {children}
    </>
  );
}
