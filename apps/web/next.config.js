/** @type {import('next').NextConfig} */
const nextConfig = {
  output: 'standalone',
  // 탭에 손을 대면 미리 불러온 화면을 30초까지만 쓴다 (기본 5분이면 회비·잔액이 낡아 보일 수 있다)
  experimental: { staleTimes: { dynamic: 0, static: 30 } },
  // 내전 화면은 관리 페이지에서 분리됐다 — 예전 주소·즐겨찾기는 새 주소로
  async redirects() {
    return [
      { source: '/lolbugi/admin/scrim', destination: '/scrim', permanent: false },
      { source: '/lolbugi/admin/stats', destination: '/scrim/stats', permanent: false },
    ];
  },
  async rewrites() {
    return [
      {
        source: '/api/:path*',
        destination: `${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001'}/api/:path*`,
      },
    ];
  },
};

module.exports = nextConfig;
