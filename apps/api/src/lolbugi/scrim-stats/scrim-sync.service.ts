import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../common/prisma/prisma.service';
import { DeeplolClient, DeeplolMatch, MIN_GROUP_PLAYERS, isDeeplolCustom } from './deeplol.client';
import { syncAllMemberProfiles } from './member-profile';
import { ScrimScorecardService } from './scrim-scorecard.service';
import { DiscordService } from './discord.service';
import { ScrimStatsService } from './scrim-stats.service';

// 딥롤 내전 통계가 제공되는 시작일 — 이보다 오래된 경기는 훑지 않는다
const GROUP_STATS_START = new Date('2024-04-18T00:00:00+09:00').getTime();
// 한 번 실행에서 계정당 훑을 최대 페이지(20판/페이지). 다음 실행에서 이어서 훑는다.
const MAX_PAGES_PER_ACCOUNT = 25;

const POSITION_MAP: Record<string, string> = {
  Top: 'TOP', Jungle: 'JUNGLE', Middle: 'MID', Bot: 'BOT', Supporter: 'SUPPORT',
};
const LANE_KEY: Record<string, string> = {
  TOP: 'Top', JUNGLE: 'Jun', MID: 'Mid', BOT: 'Bot', SUPPORT: 'Sup',
};

const normId = (s: string) => s.replace(/\s+/g, '').toLowerCase();

@Injectable()
export class ScrimSyncService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(ScrimSyncService.name);
  private running = false;
  private timer: NodeJS.Timeout | null = null;
  progress = '';

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly stats: ScrimStatsService,
    private readonly score: ScrimScorecardService,
    private readonly discord: DiscordService,
  ) {}

  onApplicationBootstrap() {
    // 매일 한 번, 한국시간 SCRIM_SYNC_DAILY_AT(기본 05:00)에 실행. off 면 자동 수집 안 함(화면 버튼만)
    const hasCode = !!this.config.get('DEEPLOL_CLASH_CODE');
    const at = (this.config.get<string>('SCRIM_SYNC_DAILY_AT') ?? '05:00').trim();
    const m = at.match(/^(\d{1,2}):(\d{2})$/);
    if (!hasCode) {
      this.logger.log('내전 자동 수집 꺼짐 — DEEPLOL_CLASH_CODE 가 .env에 없습니다 (수동 수집도 불가)');
      return;
    }
    if (!m) {
      this.logger.log(`내전 자동 수집 꺼짐 — SCRIM_SYNC_DAILY_AT=${at} (수동 수집은 화면 버튼으로 가능)`);
      return;
    }
    this.scheduleDaily(Number(m[1]), Number(m[2]));
    this.logger.log(`내전 자동 수집 켜짐 — 매일 ${at} (한국시간)`);
  }

  private scheduleDaily(hour: number, minute: number) {
    const KST = 9 * 3600_000;
    const nowKst = new Date(Date.now() + KST);
    const next = new Date(nowKst);
    next.setUTCHours(hour, minute, 0, 0);
    if (next <= nowKst) next.setUTCDate(next.getUTCDate() + 1);
    const wait = next.getTime() - nowKst.getTime();
    this.timer = setTimeout(async () => {
      await this.runSafe();
      this.scheduleDaily(hour, minute);
    }, wait);
  }

  onModuleDestroy() {
    if (this.timer) clearTimeout(this.timer);
  }

  isRunning() {
    return this.running;
  }

  /** 수집 시작 (이미 돌고 있으면 false). 완료를 기다리지 않는다. */
  start(): boolean {
    if (this.running) return false;
    void this.runSafe();
    return true;
  }

  private async runSafe() {
    if (this.running) return;
    this.running = true;
    const log = await this.prisma.scrimSyncLog.create({ data: {} });
    const client = new DeeplolClient(Number(this.config.get('SCRIM_SYNC_DELAY_MS') ?? 1200));
    let newMatches = 0;
    try {
      const r = await this.run(client);
      newMatches = r.newMatches;
      // 내부티어 자동 갱신 (운영진이 고정한 회원 제외). 실패해도 수집 결과는 그대로 남긴다
      try {
        this.progress = '내부티어 자동 갱신';
        const changed = await this.stats.autoUpdateInternalTiers();
        if (changed.length) {
          r.message += ` · 내부티어 ${changed.length}명 갱신`;
          this.logger.log(`내부티어 자동 갱신 ${changed.length}명: ${changed.map((c) => `${c.name} ${c.from ?? '-'}→${c.to}`).join(', ')}`);
        }
      } catch (e) {
        this.logger.warn(`내부티어 자동 갱신 실패: ${(e as Error).message}`);
      }
      // 예측 성적표 채점. 실패해도 수집 결과는 그대로 남긴다
      try {
        this.progress = '예측 성적표 채점';
        const msg = await this.score.afterSync();
        if (msg) r.message += ` · ${msg}`;
      } catch (e) {
        this.logger.warn(`예측 성적표 채점 실패: ${(e as Error).message}`);
      }
      await this.prisma.scrimSyncLog.update({
        where: { id: log.id },
        data: { status: 'DONE', finishedAt: new Date(), newMatches, requests: client.requests, message: r.message },
      });
      this.logger.log(`내전 수집 완료 — 새 경기 ${newMatches}판, 요청 ${client.requests}회`);
      // 새 판이 있으면 디스코드에 결과 요약. 실패해도 수집에는 영향 없음
      if (newMatches > 0) await this.discord.postResults(log.startedAt).catch((e) => this.logger.warn(`디스코드 결과 알림 실패: ${(e as Error).message}`));
    } catch (e: any) {
      this.logger.error(`내전 수집 실패: ${e?.message ?? e}`);
      await this.prisma.scrimSyncLog.update({
        where: { id: log.id },
        data: { status: 'FAILED', finishedAt: new Date(), newMatches, requests: client.requests, message: String(e?.message ?? e).slice(0, 500) },
      });
    } finally {
      this.running = false;
      this.progress = '';
    }
  }

  private async run(client: DeeplolClient): Promise<{ newMatches: number; message: string }> {
    const code = this.config.get<string>('DEEPLOL_CLASH_CODE');
    if (!code) throw new Error('DEEPLOL_CLASH_CODE 가 설정되지 않았습니다');

    // 1) 그룹 멤버 갱신
    this.progress = '서버 그룹 멤버 조회';
    const group = await client.groupMembers(code);
    // 증분 기준: 딥롤 그룹 통계의 개인별 내전 판수가 지난번보다 늘어난 계정만 훑는다
    // 탈퇴한 회원(member.status='LEFT')에 매핑된 계정은 아예 수집하지 않음 (데이터는 보존, 더 이상 수집 X)
    const before = new Map(
      (await this.prisma.lolAccount.findMany({
        where: { inGroup: true, OR: [{ memberId: null }, { member: { status: { not: 'LEFT' } } }] },
        select: { puuid: true, groupGames: true, scanDone: true, soloTierAt: true },
      })).map((a) => [a.puuid, a]),
    );
    // 탈퇴 회원 puuid 는 target 제외용
    const leftPuuids = new Set(
      (await this.prisma.lolAccount.findMany({
        where: { member: { status: 'LEFT' } },
        select: { puuid: true },
      })).map((a) => a.puuid),
    );
    const targets = new Set<string>();
    for (const g of group) {
      if (leftPuuids.has(g.puu_id)) continue; // 탈퇴 회원 계정은 수집 대상 아님
      const prev = before.get(g.puu_id);
      if (!prev || !prev.scanDone || prev.groupGames !== g.cnt) targets.add(g.puu_id);
    }
    for (const g of group) {
      await this.prisma.lolAccount.upsert({
        where: { puuid: g.puu_id },
        create: {
          puuid: g.puu_id, riotName: g.riot_name, riotTag: g.riot_tag, inGroup: true,
          soloTier: g.tier || null, groupGames: g.cnt, groupWins: g.win,
        },
        // 판수(groupGames)는 그 계정을 다 훑은 뒤에 갱신한다 — 중간에 실패하면 다음 수집에서 다시 훑도록
        // 솔랭 티어는 LP 까지 받아오는 아래 단계가 채운다 (그룹 정보에는 LP 가 없음)
        update: { riotName: g.riot_name, riotTag: g.riot_tag, inGroup: true },
      });
    }
    // 계정 ↔ 회원 연결은 운영진이 직접 한다 — 매일 수집에서 자동 연결하지 않음 (「롤 아이디로 자동 연결」 버튼은 그대로)

    // 솔랭 티어·LP: 내전과 상관없이 매일 그룹 전원 (솔랭은 내전 없이도 매일 바뀌므로)
    const rankTargets = group;
    for (const [i, g] of rankTargets.entries()) {
      this.progress = `솔랭 티어 ${i + 1}/${rankTargets.length} ${g.riot_name}#${g.riot_tag}`;
      try {
        const r = await client.soloRank(g.puu_id);
        const roman = ['', 'I', 'II', 'III', 'IV'][r?.division ?? 4] ?? 'IV';
        await this.prisma.lolAccount.update({
          where: { puuid: g.puu_id },
          data: { soloTier: r ? `${r.tier} ${roman}` : null, soloLp: r?.lp ?? null, soloTierAt: new Date() },
        });
      } catch (e) {
        this.logger.warn(`솔랭 티어 조회 실패 ${g.riot_name}#${g.riot_tag}: ${(e as Error).message}`);
      }
    }

    // 닉네임·솔랭이 바뀌었으면 연결된 회원 정보(롤 아이디·현재 티어)도 따라 바꾼다
    await syncAllMemberProfiles(this.prisma);

    if (targets.size === 0) {
      return { newMatches: 0, message: `새 내전 없음 — 솔랭 티어 ${rankTargets.length}명만 갱신` };
    }

    // 2) 판수 많은 계정부터 경기 목록 훑기 — 앞 계정에서 찾은 경기가 뒷 계정 몫도 채워준다
    const accounts = await this.prisma.lolAccount.findMany({
      where: { inGroup: true, puuid: { in: [...targets] } },
      orderBy: { groupGames: 'desc' },
    });
    const groupByPuuid = new Map(group.map((g) => [g.puu_id, g]));
    let newMatches = 0;
    for (const [i, acc] of accounts.entries()) {
      this.progress = `${i + 1}/${accounts.length} ${acc.riotName}#${acc.riotTag}`;
      const g = groupByPuuid.get(acc.puuid)!;
      newMatches += await this.scanAccount(client, { ...acc, groupGames: g.cnt });
      await this.prisma.lolAccount.update({
        where: { puuid: acc.puuid },
        data: { groupGames: g.cnt, groupWins: g.win },
      });
    }
    return { newMatches, message: `판수가 늘어난 계정 ${accounts.length}개 확인` };
  }

  private async scanAccount(
    client: DeeplolClient,
    acc: { puuid: string; groupGames: number | null; scanDone: boolean; scanCursorAt: Date | null },
  ): Promise<number> {
    const cursor = acc.scanCursorAt?.getTime() ?? 0;
    let newest = cursor;
    let found = 0;
    let done = acc.scanDone;

    for (let page = 0; page < MAX_PAGES_PER_ACCOUNT; page++) {
      const ids = await client.matchIds(acc.puuid, page * 20);
      if (ids.length === 0) { done = true; break; }

      let reachedKnown = false;
      for (const { match_id, match_creation_time } of ids) {
        const ts = match_creation_time * 1000;
        newest = Math.max(newest, ts);
        // 이미 과거까지 다 훑은 계정은 지난번 위치에 닿으면 멈춘다
        if (acc.scanDone && ts <= cursor) { reachedKnown = true; break; }
        if (ts < GROUP_STATS_START) { reachedKnown = true; done = true; break; }
        if (await this.isKnown(match_id)) continue;

        const m = await client.match(match_id);
        if (isDeeplolCustom(m.match_basic_dict.queue_id)) {
          await this.saveMatch(m);
          found++;
        } else {
          await this.prisma.seenMatch.create({ data: { id: match_id } }).catch(() => undefined);
        }
      }
      if (reachedKnown) break;

      // 과거 수집 중이면, 딥롤 그룹 판수만큼 모였을 때 이 계정은 끝
      if (!acc.scanDone && acc.groupGames != null) {
        const have = await this.prisma.scrimPlayer.count({ where: { puuid: acc.puuid } });
        if (have >= acc.groupGames) { done = true; break; }
      }
    }

    await this.prisma.lolAccount.update({
      where: { puuid: acc.puuid },
      data: {
        scanDone: done,
        // 과거 수집이 끝난 뒤에만 커서를 의미 있게 쓴다
        scanCursorAt: newest ? new Date(newest) : null,
      },
    });
    return found;
  }

  /**
   * 딥롤이 목록을 주지 않는 30일 이전 내전 채우기 (한 번만 돌리는 작업 — src/cli/scrim-backfill.ts).
   * 경기 번호는 라이엇 공식 API 에서, 경기 내용은 평소처럼 딥롤에서 가져온다.
   * 라이엇이 주는 계정 id 는 API 키마다 달라 DB 의 puuid 를 쓸 수 없으므로 닉네임#태그로 다시 찾는다.
   */
  async backfill(apiKey: string, since: Date, log: (s: string) => void) {
    const accounts = await this.prisma.lolAccount.findMany({
      where: { OR: [{ inGroup: true }, { memberId: { not: null } }, { departed: true }] },
    });
    const ours = new Set(accounts.map((a) => a.puuid));
    const riot = async <T>(path: string): Promise<T | null> => {
      for (let i = 0; i < 4; i++) {
        await new Promise((r) => setTimeout(r, 1300)); // 개발용 키 한도 2분 100회
        const res = await fetch(`https://asia.api.riotgames.com${path}`, { headers: { 'X-Riot-Token': apiKey } });
        if (res.ok) return (await res.json()) as T;
        if (res.status === 404) return null;
        if (res.status === 401 || res.status === 403) throw new Error('라이엇 API 키가 잘못됐거나 만료됐습니다');
        await new Promise((r) => setTimeout(r, (Number(res.headers.get('retry-after')) || 5) * 1000));
      }
      throw new Error(`라이엇 API 응답 실패: ${path.split('?')[0]}`);
    };

    const ids = new Set<string>();
    for (const [i, a] of accounts.entries()) {
      const name = `${a.riotName}#${a.riotTag}`;
      const me = await riot<{ puuid: string }>(
        `/riot/account/v1/accounts/by-riot-id/${encodeURIComponent(a.riotName)}/${encodeURIComponent(a.riotTag)}`,
      );
      if (!me) { log(`[${i + 1}/${accounts.length}] ${name} — 라이엇에서 못 찾음 (닉네임 변경)`); continue; }
      let n = 0;
      for (let start = 0; ; start += 100) {
        const page = (await riot<string[]>(
          `/lol/match/v5/matches/by-puuid/${me.puuid}/ids?type=tourney&startTime=${Math.floor(since.getTime() / 1000)}&start=${start}&count=100`,
        )) ?? [];
        page.forEach((id) => ids.add(id));
        n += page.length;
        if (page.length < 100) break;
      }
      log(`[${i + 1}/${accounts.length}] ${name} — 내전 ${n}판 (딥롤 집계 ${a.groupGames ?? '-'}판)`);
    }

    const result = { found: ids.size, known: 0, saved: 0, otherClan: 0, notCustom: 0, failed: 0 };
    const client = new DeeplolClient(Number(this.config.get('SCRIM_SYNC_DELAY_MS') ?? 1200));
    for (const id of ids) {
      if (await this.prisma.scrimMatch.findUnique({ where: { id }, select: { id: true } })) { result.known++; continue; }
      try {
        const m = await client.match(id);
        if (!isDeeplolCustom(m.match_basic_dict.queue_id)) result.notCustom++;
        else if (m.participants_list.filter((p) => ours.has(p.puu_id)).length < MIN_GROUP_PLAYERS) result.otherClan++;
        else {
          await this.saveMatch(m);
          log(`저장 ${++result.saved}판째 — ${new Date(m.match_basic_dict.creation_timestamp * 1000).toISOString().slice(0, 10)}`);
        }
      } catch (e) {
        result.failed++;
        log(`실패 ${id}: ${(e as Error).message}`);
      }
    }
    return result;
  }

  private async isKnown(id: string): Promise<boolean> {
    const [m, s] = await Promise.all([
      this.prisma.scrimMatch.findUnique({ where: { id }, select: { id: true } }),
      this.prisma.seenMatch.findUnique({ where: { id }, select: { id: true } }),
    ]);
    return !!(m || s);
  }

  private async saveMatch(m: DeeplolMatch) {
    const b = m.match_basic_dict;
    const seq = m.time_analysis?.concat_seq_dict ?? {};
    const laneScoreAt = (minute: number, side: string, position: string): number | null => {
      const keys = Object.keys(seq).map(Number).filter((k) => !isNaN(k) && k <= minute);
      if (keys.length === 0) return null;
      const row = seq[String(Math.max(...keys))];
      const v = row?.[`${side === 'BLUE' ? 'B' : 'R'}_${LANE_KEY[position]}`];
      return typeof v === 'number' ? v : null;
    };

    // 처음 보는 계정(그룹 밖 용병 등)도 계정으로 남겨 둔다.
    // 경기 안의 닉네임은 '그 판 당시' 닉네임이다 — 과거 경기를 훑을 때 옛 닉네임으로 되돌리지 않도록
    // 그룹 계정은 그룹 정보(현재 닉네임)만 믿고, 그룹 밖 계정은 지금까지 본 경기보다 새 경기일 때만 바꾼다.
    const playedAt = new Date(b.creation_timestamp * 1000);
    for (const p of m.participants_list) {
      const acc = await this.prisma.lolAccount.findUnique({ where: { puuid: p.puu_id }, select: { inGroup: true } });
      if (!acc) {
        await this.prisma.lolAccount.create({ data: { puuid: p.puu_id, riotName: p.riot_id_name, riotTag: p.riot_id_tag_line } });
        continue;
      }
      if (acc.inGroup) continue;
      const latest = await this.prisma.scrimPlayer.findFirst({
        where: { puuid: p.puu_id }, orderBy: { match: { playedAt: 'desc' } }, select: { match: { select: { playedAt: true } } },
      });
      if (!latest || latest.match.playedAt <= playedAt) {
        await this.prisma.lolAccount.update({ where: { puuid: p.puu_id }, data: { riotName: p.riot_id_name, riotTag: p.riot_id_tag_line } });
      }
    }

    await this.prisma.scrimMatch.create({
      data: {
        id: b.match_id,
        queueId: b.queue_id,
        name: b.tournament_name || null,
        playedAt: new Date(b.creation_timestamp * 1000),
        durationSec: b.game_duration,
        blueWin: b.blue_win,
        remake: b.is_remake,
        avgTier: b.avg_tier || null,
        gameVersion: b.game_version || null,
        players: {
          create: m.participants_list.map((p) => {
            const position = POSITION_MAP[p.position] ?? p.position.toUpperCase();
            const f = p.final_stat_dict;
            const l = p.lane_stat_dict;
            return {
              puuid: p.puu_id,
              side: p.side,
              position,
              championId: p.champion_id,
              win: p.is_win,
              tier: p.tier ? `${p.tier} ${p.division ?? ''}`.trim() : null,
              kills: f.kills, deaths: f.deaths, assists: f.assists, cs: f.cs,
              gold: p.total_gold,
              damageToChampions: p.total_damage_dealt_to_champion,
              damageTaken: p.total_damage_taken,
              killParticipation: f.kill_point,
              visionWardsBought: f.vision_wards_bought,
              wardsPlaced: f.wards_placed,
              wardsKilled: f.wards_killed,
              aiScore: p.ai_score,
              mvp: p.mvp,
              ace: p.ace,
              multiKills: JSON.stringify({
                double: p.double_kills, triple: p.triple_kills, quadra: p.quadra_kills, penta: p.penta_kills,
              }),
              laneKills: l.kills, laneDeaths: l.deaths, laneAssists: l.assists, laneCs: l.cs,
              laneAiScore: l.ai_score,
              laneScore10: laneScoreAt(10, p.side, position),
              laneScore15: laneScoreAt(15, p.side, position),
            };
          }),
        },
      },
    });
  }

  /** 회원의 롤 아이디(소환사명#태그)와 같은 계정을 회원에 자동 연결 (이미 연결된 건 건드리지 않음) */
  async autoLinkMembers(): Promise<number> {
    const members = await this.prisma.member.findMany({
      where: { lolId: { not: null } },
      select: { id: true, lolId: true },
    });
    const byId = new Map(members.map((m) => [normId(m.lolId!), m.id]));
    const accounts = await this.prisma.lolAccount.findMany({ where: { memberId: null } });
    let linked = 0;
    for (const a of accounts) {
      const memberId = byId.get(normId(`${a.riotName}#${a.riotTag}`));
      if (memberId) {
        await this.prisma.lolAccount.update({ where: { puuid: a.puuid }, data: { memberId } });
        linked++;
      }
    }
    return linked;
  }
}
