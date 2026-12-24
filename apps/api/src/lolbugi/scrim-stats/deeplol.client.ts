
/**
 * 딥롤 웹사이트가 내부적으로 쓰는 API 호출부.
 * 공개 API 가 아니므로 구조가 바뀌면 여기만 고치면 되도록 한곳에 모은다.
 * 요청 간격(SCRIM_SYNC_DELAY_MS)을 두어 딥롤 서버에 부담을 주지 않는다.
 */

export type DeeplolGroupMember = {
  puu_id: string;
  riot_name: string;
  riot_tag: string;
  tier: string;
  cnt: number;
  win: number;
};

export type DeeplolParticipant = {
  puu_id: string;
  riot_id_name: string;
  riot_id_tag_line: string;
  champion_id: number;
  side: 'BLUE' | 'RED';
  position: string;
  tier: string;
  division: number;
  total_damage_dealt_to_champion: number;
  total_damage_taken: number;
  total_gold: number;
  is_win: boolean;
  mvp: boolean;
  ace: boolean;
  ai_score: number;
  penta_kills: number;
  quadra_kills: number;
  triple_kills: number;
  double_kills: number;
  lane_stat_dict: StatDict;
  final_stat_dict: StatDict;
};

type StatDict = {
  ai_score: number;
  kills: number;
  deaths: number;
  assists: number;
  cs: number;
  kill_point: number;
  vision_wards_bought: number;
  wards_killed: number;
  wards_placed: number;
};

export type DeeplolMatch = {
  match_basic_dict: {
    match_id: string;
    queue_id: number;
    creation_timestamp: number;
    game_duration: number;
    avg_tier: string;
    blue_win: boolean;
    is_remake: boolean;
    game_version: string;
    tournament_name: string | null;
  };
  participants_list: DeeplolParticipant[];
  time_analysis?: {
    concat_seq_dict?: Record<string, Record<string, unknown>>;
  };
};

const API = 'https://b2c-api.deeplol.gg';
const CDN = 'https://b2c-api-cdn.deeplol.gg';
const HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0',
  Accept: 'application/json',
};

export class DeeplolClient {
  private lastCall = 0;
  requests = 0;

  constructor(private readonly delayMs: number) {}

  private async throttle() {
    const wait = this.lastCall + this.delayMs - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    this.lastCall = Date.now();
    this.requests++;
  }

  private async request<T>(url: string, init: RequestInit, referer: string, retries = 2): Promise<T> {
    await this.throttle();
    const res = await fetch(url, {
      ...init,
      headers: { ...HEADERS, Referer: referer, Origin: referer.replace(/\/$/, ''), ...(init.headers ?? {}) },
    });
    if (!res.ok) {
      if (retries > 0 && res.status >= 500) {
        await new Promise((r) => setTimeout(r, 3000));
        return this.request<T>(url, init, referer, retries - 1);
      }
      throw new Error(`deeplol ${res.status} ${url.split('?')[0]}`);
    }
    return (await res.json()) as T;
  }

  /** 클랜(그룹) 로그인 → 그룹 멤버별 내전 통계 */
  async groupMembers(code: string): Promise<DeeplolGroupMember[]> {
    const url = `${API}/tournament/tournament_login?password=${encodeURIComponent(code)}`;
    const data = await this.request<{
      server_id?: number;
      tournament_stats?: { tournament_stats_all_list?: DeeplolGroupMember[] };
    }>(
      url,
      { method: 'POST', body: JSON.stringify({ password: code }), headers: { 'Content-Type': 'application/json' } },
      'https://clash.deeplol.gg/',
    );
    if (!data.server_id) throw new Error('딥롤 그룹 로그인 실패 (코드 확인 필요)');
    return data.tournament_stats?.tournament_stats_all_list ?? [];
  }

  /** 계정의 현재 솔랭 티어·LP (딥롤 전적 화면과 같은 값). 랭크가 없으면 null */
  async soloRank(puuid: string): Promise<{ tier: string; division: number; lp: number } | null> {
    const url = `${CDN}/summoner/summoner-realtime?platform_id=KR&summoner_id=&puu_id=${encodeURIComponent(puuid)}`;
    const data = await this.request<{
      season_tier_info_dict?: { ranked_solo_5x5?: { tier?: string; division?: number; league_points?: number } };
    }>(url, { method: 'GET' }, 'https://www.deeplol.gg/');
    const solo = data.season_tier_info_dict?.ranked_solo_5x5;
    if (!solo?.tier || /UNRANK|NONE/i.test(solo.tier)) return null;
    return { tier: solo.tier, division: solo.division ?? 4, lp: solo.league_points ?? 0 };
  }

  /** 롤 아이디(이름#태그)로 계정 찾기 — 대소문자가 달라도 찾고, 딥롤에 적힌 원래 표기로 돌려준다. 없으면 null */
  async findByRiotId(name: string, tag: string): Promise<{ puuid: string; riotName: string; riotTag: string } | null> {
    const url = `${CDN}/summoner/summoner?riot_id_name=${encodeURIComponent(name)}&riot_id_tag_line=${encodeURIComponent(tag)}&platform_id=KR`;
    let data: { summoner_basic_info_dict?: { puu_id?: string; riot_id_name?: string; riot_id_tag_line?: string } };
    try {
      data = await this.request(url, { method: 'GET' }, 'https://www.deeplol.gg/');
    } catch (e) {
      if (/deeplol 4\d\d/.test((e as Error).message)) return null;
      throw e;
    }
    const d = data.summoner_basic_info_dict;
    if (!d?.puu_id) return null;
    return { puuid: d.puu_id, riotName: d.riot_id_name || name, riotTag: d.riot_id_tag_line || tag };
  }

  /** 계정의 경기 ID 목록 (최신순, 20개씩) */
  async matchIds(puuid: string, offset: number): Promise<{ match_id: string; match_creation_time: number }[]> {
    const url =
      `${CDN}/match/matches?puu_id=${encodeURIComponent(puuid)}&platform_id=KR&offset=${offset}` +
      `&count=20&queue_type=ALL&champion_id=0&only_list=1&last_updated_at=0`;
    const data = await this.request<{ match_id_list?: { match_id: string; match_creation_time: number }[] }>(
      url, { method: 'GET' }, 'https://www.deeplol.gg/',
    );
    return data.match_id_list ?? [];
  }

  async match(matchId: string): Promise<DeeplolMatch> {
    const url = `${CDN}/match/match-cached?match_id=${encodeURIComponent(matchId)}&platform_id=KR`;
    return this.request<DeeplolMatch>(url, { method: 'GET' }, 'https://www.deeplol.gg/');
  }
}

/** 딥롤 내전(커스텀 코드) 경기 판별 — 딥롤 화면과 같은 기준 */
export function isDeeplolCustom(queueId: number): boolean {
  return queueId >= 3100 && queueId <= 3230;
}

/** 한 판 10명 중 우리 모임 계정이 이만큼은 있어야 우리 내전으로 본다 (실측: 우리 판은 10명, 남의 판은 1명) */
export const MIN_GROUP_PLAYERS = 5;
