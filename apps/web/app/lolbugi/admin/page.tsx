import { serverFetch } from '@/lib/api';
import HomeView from './home/home-layouts';
import { getHomeSummary } from './home/home-data';

// 관리 홈 — 레이아웃은 설정 [홈 레이아웃]에서 고른다 (기본 사이드 메뉴형)
export default async function LolbugiAdminHome() {
  const [data, layoutRes] = await Promise.all([
    getHomeSummary(),
    serverFetch('/api/settings/home-layout').catch(() => null),
  ]);
  const layout: string = layoutRes?.ok ? (await layoutRes.json())?.layout ?? 'sidebar' : 'sidebar';
  return <HomeView data={data} layout={layout} />;
}
