import type { Metadata } from 'next';
import NextTopLoader from 'nextjs-toploader';
import './globals.css';
import { ThemeProvider } from '@/components/theme-provider';
import { Toaster } from '@/components/ui/sonner';
import { SessionWatch } from '@/components/session-watch';
import { PresenceDock } from '@/components/presence-dock';
import { PermDeniedToast } from '@/components/perm-denied-toast';

export const metadata: Metadata = {
  title: 'tj-labs',
  description: 'Personal platform by taejin',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="ko" suppressHydrationWarning>
      <body className="font-sans antialiased">
        <NextTopLoader color="#a78bfa" height={2.5} showSpinner={false} shadow="0 0 10px #a78bfa,0 0 5px #a78bfa" />
        <ThemeProvider
          attribute="class"
          defaultTheme="dark"
          enableSystem
          disableTransitionOnChange
        >
          {children}
          <Toaster richColors />
          <PermDeniedToast />
          <SessionWatch />
          <PresenceDock />
        </ThemeProvider>
      </body>
    </html>
  );
}
