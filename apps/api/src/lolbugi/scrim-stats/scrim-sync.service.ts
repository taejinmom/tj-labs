import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../common/prisma/prisma.service';
import { DeeplolClient, DeeplolMatch, isDeeplolCustom } from './deeplol.client';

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
  ) {}

  onApplicationBootstrap() {
    const hours = Number(this.config.get('SCRIM_SYNC_INTERVAL_HOURS') ?? 24);
    if (!this.config.get('DEEPLOL_CLASH_CODE') || !(hours > 0)) {
      this.logger.log('내전 자동 수집 꺼짐 (DEEPLOL_CLASH_CODE 없음 또는 주기 0)');
      return;
    }
    // 기동 1분 뒤 첫 실행, 이후 주기마다
    setTimeout(() => this.runSafe(), 60_000);
    this.timer = setInterval(() => this.runSafe(), hours * 3600_000);
    this.logger.log(`내전 자동 수집 켜짐 — ${hours}시간마다`);
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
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
      newMatches = await this.run(client);
      await this.prisma.scrimSyncLog.update({
        where: { id: log.id },
        data: { status: 'DONE', finishedAt: new Date(), newMatches, requests: client.requests },
      });
      this.logger.log(`내전 수집 완료 — 새 경기 ${newMatches}판, 요청 ${client.requests}회`);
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

  private async run(client: DeeplolClient): Promise<number> {
    const code = this.config.get<string>('DEEPLOL_CLASH_CODE');
    if (!code) throw new Error('DEEPLOL_CLASH_CODE 가 설정되지 않았습니다');

    // 1) 그룹 멤버 갱신
    this.progress = '딥롤 그룹 멤버 조회';
    const group = await client.groupMembers(code);
    for (const g of group) {
      await this.prisma.lolAccount.upsert({
        where: { puuid: g.puu_id },
        create: {
          puuid: g.puu_id, riotName: g.riot_name, riotTag: g.riot_tag, inGroup: true,
          soloTier: g.tier || null, groupGames: g.cnt, groupWins: g.win,
        },
        update: {
          riotName: g.riot_name, riotTag: g.riot_tag, inGroup: true,
          soloTier: g.tier || null, groupGames: g.cnt, groupWins: g.win,
        },
      });
    }
    await this.autoLinkMembers();

    // 2) 판수 많은 계정부터 경기 목록 훑기 — 앞 계정에서 찾은 경기가 뒷 계정 몫도 채워준다
    const accounts = await this.prisma.lolAccount.findMany({
      where: { inGroup: true },
      orderBy: { groupGames: 'desc' },
    });
    let newMatches = 0;
    for (const [i, acc] of accounts.entries()) {
      this.progress = `${i + 1}/${accounts.length} ${acc.riotName}#${acc.riotTag}`;
      newMatches += await this.scanAccount(client, acc);
    }
    return newMatches;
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

    // 처음 보는 계정(그룹 밖 용병 등)도 계정으로 남겨 둔다
    for (const p of m.participants_list) {
      await this.prisma.lolAccount.upsert({
        where: { puuid: p.puu_id },
        create: { puuid: p.puu_id, riotName: p.riot_id_name, riotTag: p.riot_id_tag_line },
        update: { riotName: p.riot_id_name, riotTag: p.riot_id_tag_line },
      });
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
