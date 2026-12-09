/** @type {import('next').NextConfig} */
const nextConfig = {
  output: 'standalone',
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
