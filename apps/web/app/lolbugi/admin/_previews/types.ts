import type { Users } from 'lucide-react';

export type Menu = {
  key: string;
  href: string;
  title: string;
  description: string;
  Icon: typeof Users;
  accent: string;
};

export type RecentTx = {
  id: number;
  type: string;
  category: string;
  amount: number;
  description: string | null;
  occurredAt: string;
  member: { id: number; name: string } | null;
  relatedTeam: string | null;
};

export type UpcomingEvent = {
  id: number;
  name: string;
  type: string;
  heldAt: string;
  _count: { participations: number };
};

export type HomeData = {
  balance: number;
  recent: RecentTx[];
  memberCount: number;
  eventCount: number;
  upcoming: UpcomingEvent[];
  visibility: Record<string, 'PUBLIC' | 'PREVIEW' | 'HIDDEN'>;
  role: string;
  name: string | null;
  layout: string;
  visibleMenus: Menu[];
};

export const TYPE_LABEL: Record<string, string> = {
  TOURNAMENT: '토너먼트',
  SCRIM_LEAGUE: '내전 리그',
  ETC: '기타',
};

export const CATEGORY_LABEL: Record<string, string> = {
  FEE_INCOME: '회비 수금',
  EVENT_INCOME: '이벤트 수금',
  REFUND: '환급',
  EVENT_COST: '이벤트 운영비',
  MISC: '기타',
  OTHER_INCOME: '기타 수입',
};
