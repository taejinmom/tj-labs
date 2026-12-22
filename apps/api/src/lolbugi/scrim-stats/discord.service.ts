import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  ActionRowBuilder, ApplicationCommandOptionType, AutocompleteInteraction, ButtonBuilder, ButtonStyle, ChatInputCommandInteraction,
  Client, EmbedBuilder, Events, GatewayIntentBits, MessageFlags, ModalBuilder, type ModalSubmitInteraction,
  type RESTPostAPIChatInputApplicationCommandsJSONBody, type SendableChannels, TextInputBuilder, TextInputStyle,
} from 'discord.js';
import { syncMemberProfile } from './member-profile';
import { PrismaService } from '../../common/prisma/prisma.service';
import { ScrimStatsService } from './scrim-stats.service';

// 롤부기 디스코드 봇 — 팀 편성·내전 결과 알림과 조회 명령어.
// 내부티어·추천 티어·레이팅은 운영진 판단용이라 디스코드에는 내보내지 않는다 (솔랭 티어·승패·KDA 만).
// DISCORD_BOT_TOKEN 이 없으면 켜지지 않는다 (로컬 개발 기본값)

// 라인은 영문 대문자 굵게 — 이모지보다 깔끔하게
const LANE_ICON: Record<string, string> = { TOP: '**TOP**', JUNGLE: '**JGL**', MID: '**MID**', BOT: '**BOT**', SUPPORT: '**SUP**' };
const LANE_ORDER = ['TOP', 'JUNGLE', 'MID', 'BOT', 'SUPPORT'];
const PERIOD: Record<string, string> = { month: '이번 달', prev: '지난달', '30d': '최근 30일', all: '전체' };
// 카드 색 — 사이트와 같은 결 (블루·레드는 진영, 보라는 롤부기)
const BLUE = 0x3b82f6, RED = 0xef4444, BRAND = 0x8b5cf6, GOLD = 0xf59e0b;
const MIN_RANK_GAMES = 5; // 승률·KDA 순위는 이만큼은 뛴 사람만 (2판 100% 가 1등이 되지 않게)
const LINK_BUTTON = 'lolbugi-link', LINK_MODAL = 'lolbugi-link-modal';
const norm = (x: string) => x.replace(/\s+/g, '').toLowerCase();
const SITE = 'tj-labs.dev';

/** 승률 막대 ▰▰▰▱▱ (10칸) */
const bar = (pct: number) => { const n = Math.round(Math.min(Math.max(pct, 0), 100) / 10); return '▰'.repeat(n) + '▱'.repeat(10 - n); };
const kda = (k: number, d: number, a: number) => `\`${k}/${d}/${a}\``;
const laneLabel = (lane?: string) => (lane && LANE_ICON[lane] ? LANE_ICON[lane] : '');
const brand = (e: EmbedBuilder, footer = SITE) => e.setAuthor({ name: '롤부기 내전' }).setFooter({ text: footer });

const COMMANDS: RESTPostAPIChatInputApplicationCommandsJSONBody[] = [
  {
    name: '전적', description: '롤부기 내전 전적',
    options: [
      { type: ApplicationCommandOptionType.String, name: '이름', description: '회원 이름', required: true, autocomplete: true },
      { type: ApplicationCommandOptionType.String, name: '기간', description: '기본: 전체', choices: Object.entries(PERIOD).map(([value, name]) => ({ name, value })) },
    ],
  },
  {
    name: '랭킹', description: '롤부기 내전 순위 (10위까지)',
    options: [
      { type: ApplicationCommandOptionType.String, name: '기준', description: '기본: 승률', choices: ['승률', '판수', 'KDA', 'MVP'].map((v) => ({ name: v, value: v })) },
      { type: ApplicationCommandOptionType.String, name: '기간', description: '기본: 이번 달', choices: Object.entries(PERIOD).map(([value, name]) => ({ name, value })) },
    ],
  },
  { name: '계정연결', description: '내 롤 계정을 롤부기 회원 정보에 연결' },
  { name: '사용법', description: '롤부기 내전봇 명령어 안내' },
  {
    name: '최근', description: '최근 내전 결과',
    options: [{ type: ApplicationCommandOptionType.Integer, name: '판수', description: '기본 3판 (최대 5판)', min_value: 1, max_value: 5 }],
  },
];

export type TeamPost = { title: string; blue: { name: string; lane?: string }[]; red: { name: string; lane?: string }[] };

@Injectable()
export class DiscordService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(DiscordService.name);
  private client: Client | null = null;
  // DB 오버라이드 — SUPER 가 설정 화면에서 바꾼 값. 없으면 env fallback
  private enabledOverride: boolean | null = null;
  private channelIdOverride: string | null = null;

  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
    private readonly stats: ScrimStatsService,
  ) {}

  /** 알림을 보낼 수 있는지 — 화면이 「디스코드로 보내기」 버튼을 보일지 정한다 */
  get enabled() {
    const on = this.enabledOverride ?? true;
    return on && !!this.client?.isReady() && !!this.resolveChannelId();
  }

  private resolveChannelId(): string | null {
    return this.channelIdOverride ?? this.config.get<string>('DISCORD_CHANNEL_ID') ?? null;
  }

  async getConfig() {
    return {
      enabled: this.enabledOverride ?? true,
      channelId: this.channelIdOverride ?? '',
      envChannelId: this.config.get<string>('DISCORD_CHANNEL_ID') ?? '',
      resolvedChannelId: this.resolveChannelId() ?? '',
      hasToken: !!this.config.get<string>('DISCORD_BOT_TOKEN'),
      botReady: !!this.client?.isReady(),
    };
  }

  async updateConfig(opts: { enabled?: boolean; channelId?: string }) {
    if (opts.enabled !== undefined) {
      this.enabledOverride = opts.enabled;
      await this.prisma.appSetting.upsert({
        where: { key: 'discord.enabled' },
        create: { key: 'discord.enabled', value: String(opts.enabled) },
        update: { value: String(opts.enabled) },
      });
    }
    if (opts.channelId !== undefined) {
      const v = (opts.channelId || '').trim();
      this.channelIdOverride = v || null;
      if (v) {
        await this.prisma.appSetting.upsert({
          where: { key: 'discord.channelId' },
          create: { key: 'discord.channelId', value: v },
          update: { value: v },
        });
      } else {
        await this.prisma.appSetting.deleteMany({ where: { key: 'discord.channelId' } });
      }
    }
    return this.getConfig();
  }

  async onModuleInit() {
    // DB 오버라이드 먼저 로드
    try {
      const e = await this.prisma.appSetting.findUnique({ where: { key: 'discord.enabled' } });
      if (e) this.enabledOverride = e.value === 'true';
      const c = await this.prisma.appSetting.findUnique({ where: { key: 'discord.channelId' } });
      if (c?.value) this.channelIdOverride = c.value;
    } catch { /* DB 미초기화 시 무시 */ }

    const token = this.config.get<string>('DISCORD_BOT_TOKEN');
    if (!token) { this.logger.log('디스코드 봇 꺼짐 — DISCORD_BOT_TOKEN 이 없습니다'); return; }
    const client = new Client({ intents: [GatewayIntentBits.Guilds] });
    client.once(Events.ClientReady, async (c) => {
      this.logger.log(`디스코드 봇 켜짐 — ${c.user.tag}`);
      try {
        const guild = this.config.get<string>('DISCORD_GUILD_ID');
        // 서버를 정하면 명령어가 바로 보인다 (전체 등록은 반영에 시간이 걸림)
        const registered = guild
          ? await c.application.commands.set(COMMANDS, guild)
          : await c.application.commands.set(COMMANDS);
        this.logger.log(`디스코드 명령어 ${registered.size}개 등록 — ${guild ? `guild=${guild}` : 'global (반영에 최대 1시간)'} · 목록: ${[...registered.values()].map((x) => '/' + x.name).join(', ')}`);
      } catch (e) {
        this.logger.warn(`명령어 등록 실패: ${(e as Error).message}`);
      }
    });
    client.on(Events.InteractionCreate, (i) => {
      if (i.isAutocomplete()) void this.autocomplete(i).catch(() => undefined);
      else if (i.isChatInputCommand() && i.commandName === '계정연결') void i.showModal(this.linkModal()).catch(() => undefined);
      // 사용법은 물어본 사람에게만 보인다 (채널을 어지럽히지 않게)
      else if (i.isChatInputCommand() && i.commandName === '사용법') void i.reply({ embeds: [this.help()], flags: MessageFlags.Ephemeral }).catch(() => undefined);
      else if (i.isChatInputCommand()) void this.command(i);
      else if (i.isButton() && i.customId === LINK_BUTTON) void i.showModal(this.linkModal()).catch(() => undefined);
      else if (i.isButton() && i.customId.startsWith('req:')) void this.handleAccessReqButton(i).catch(() => undefined);
      else if (i.isModalSubmit() && i.customId === LINK_MODAL) void this.linkSubmit(i);
    });
    client.on(Events.Error, (e) => this.logger.warn(`디스코드 오류: ${e.message}`));
    this.client = client;
    // 로그인 실패(토큰 오류·네트워크)로 API 전체가 죽지 않게 기다리지 않는다
    client.login(token).catch((e) => { this.logger.warn(`디스코드 로그인 실패: ${(e as Error).message}`); this.client = null; });
  }

  async onModuleDestroy() {
    await this.client?.destroy();
  }

  // ───────── 알림 ─────────

  private async channel(): Promise<SendableChannels | null> {
    // enabledOverride 가 false 로 켜져 있으면 전송 자체를 중단한다 (토글 OFF)
    if (this.enabledOverride === false) return null;
    const id = this.resolveChannelId();
    if (!this.client?.isReady() || !id) return null;
    const ch = await this.client.channels.fetch(id).catch(() => null);
    return ch?.isSendable() ? ch : null;
  }

  /** 팀 짜기·팀장 뽑기에서 확정한 팀 */
  async postTeams(t: TeamPost): Promise<boolean> {
    const ch = await this.channel();
    if (!ch) return false;
    const line = (p: { name: string; lane?: string }) => (laneLabel(p.lane) ? `${laneLabel(p.lane)}　${p.name}` : p.name);
    const sort = (l: TeamPost['blue']) => [...l].sort((a, b) => LANE_ORDER.indexOf(a.lane ?? '') - LANE_ORDER.indexOf(b.lane ?? ''));
    const embed = brand(new EmbedBuilder(), 'GL HF! · ' + SITE)
      .setTitle(`⚔️ ${t.title}`)
      .setColor(BRAND)
      .setDescription('🔵 **블루**　vs　**레드** 🔴')
      .addFields(
        { name: '🔵 블루 팀', value: sort(t.blue).map(line).join('\n') || '-', inline: true },
        { name: '\u200b', value: '\u200b', inline: true },
        { name: '🔴 레드 팀', value: sort(t.red).map(line).join('\n') || '-', inline: true },
      )
      .setTimestamp(new Date());
    try {
      await ch.send({ embeds: [embed] });
    } catch (e) {
      this.logger.warn(`팀 편성 알림 실패 — 알림 채널이 채팅 채널인지, 봇이 그 채널을 볼 수 있는지 확인: ${(e as Error).message}`);
      return false;
    }
    return true;
  }

  /** 새벽 수집 뒤 — 이번 수집으로 새로 들어온 판 요약 */
  async postResults(since: Date): Promise<void> {
    const ch = await this.channel();
    if (!ch) return;
    const matches = await this.prisma.scrimMatch.findMany({
      where: { createdAt: { gte: since }, remake: false }, orderBy: { playedAt: 'asc' }, include: { players: true },
    });
    const { matches: ours, players, keyOf } = await this.stats.load();
    const ourIds = new Set(ours.map((m) => m.id));
    const list = matches.filter((m) => ourIds.has(m.id));
    if (!list.length) return;
    const nameOf = (puuid: string) => players.get(keyOf(puuid))?.name ?? '?';
    const champs = await this.champInfo();

    // 이번 묶음에서 가장 많이 이긴 사람
    const wins = new Map<string, { w: number; g: number }>();
    for (const m of list) for (const p of m.players) {
      const k = nameOf(p.puuid);
      const v = wins.get(k) ?? { w: 0, g: 0 };
      v.g++; if (p.win) v.w++;
      wins.set(k, v);
    }
    const top = [...wins.entries()].filter(([, v]) => v.w > 0).sort((a, b) => b[1].w - a[1].w || a[1].g - b[1].g).slice(0, 3);
    const medal = ['🥇', '🥈', '🥉'];
    const head = brand(new EmbedBuilder())
      .setTitle(`🌙 내전 결과 · ${list.length}판`)
      .setColor(BRAND)
      .setDescription(top.length ? top.map(([n, v], i) => `${medal[i]} **${n}**　${v.w}승 ${v.g - v.w}패`).join('\n') : null)
      .setTimestamp(new Date());

    // 판마다 카드 한 장 — 이긴 진영 색, MVP 챔피언 그림 (한 메시지에 카드 10장까지라 최근 9판)
    const shown = list.slice(-9);
    const cards = shown.map((m, i) => {
      const n = list.length - shown.length + i + 1;
      const mvp = m.players.find((p) => p.mvp);
      const team = (win: boolean) => m.players.filter((p) => p.win === win)
        .sort((a, b) => LANE_ORDER.indexOf(a.position ?? '') - LANE_ORDER.indexOf(b.position ?? ''))
        .map((p) => `${LANE_ICON[p.position ?? ''] ?? ''}　${nameOf(p.puuid)}`).join('\n');
      const e = new EmbedBuilder()
        .setColor(m.blueWin ? BLUE : RED)
        .setTitle(`${n}판　${m.blueWin ? '🔵 블루 승리' : '🔴 레드 승리'}`)
        .addFields(
          { name: '🏆 이긴 팀', value: team(true) || '-', inline: true },
          { name: '💧 진 팀', value: team(false) || '-', inline: true },
        )
        .setFooter({ text: `⏱ ${Math.round(m.durationSec / 60)}분` });
      if (mvp) {
        const c = champs[mvp.championId];
        e.addFields({ name: '⭐ MVP', value: `**${nameOf(mvp.puuid)}**${c ? ` · ${c.name}` : ''}　${kda(mvp.kills, mvp.deaths, mvp.assists)}` });
        if (c) e.setThumbnail(c.icon);
      }
      return e;
    });
    await ch.send({ embeds: [head, ...cards], ...(await this.linkPrompt(list.flatMap((m) => m.players.map((p) => p.puuid)), head)) });
  }

  // ───────── 명령어 ─────────

  private help() {
    return brand(new EmbedBuilder(), `이 안내는 나에게만 보여요 · ${SITE}`)
      .setTitle('📖 롤부기 내전봇 사용법')
      .setColor(BRAND)
      .setDescription('채팅창에 `/` 를 치면 명령어가 나와요. 내전 기록은 매일 새벽 2시에 모아요.')
      .addFields(
        { name: '/전적 `이름` `기간`', value: '내 내전 전적 — 승률 · KDA · MVP · 라인별 성적 · 많이 한 챔피언\n예) `/전적 이름:홍길동 기간:이번 달` (이름은 치면 자동완성)' },
        { name: '/랭킹 `기준` `기간`', value: '승률 · 판수 · KDA · MVP 순위 10위까지\n승률 · KDA 는 5판 이상 뛴 회원만 · 기본은 이번 달 승률' },
        { name: '/최근 `판수`', value: '최근 내전 결과 (기본 3판, 최대 5판) — 양 팀 챔피언 · KDA · MVP' },
        { name: '/계정연결', value: '내 롤 계정을 회원 이름에 연결해요. 롤 아이디(이름#태그)와 회원 이름을 넣으면 끝\n연결해야 전적 · 랭킹에 내 기록이 잡혀요' },
        { name: '자동 알림', value: '• 팀 짜기에서 「디스코드」 버튼을 누르면 팀 편성이 올라와요\n• 새벽 수집에서 새 판이 있으면 결과가 올라와요' },
      );
  }

  private async command(i: ChatInputCommandInteraction) {
    try {
      await i.deferReply(); // 통계 계산이 3초를 넘을 수 있다 — 먼저 「생각 중」으로 받아 둔다
      if (i.commandName === '전적') await i.editReply({ embeds: [await this.record(i.options.getString('이름', true), i.options.getString('기간') ?? 'all')] });
      else if (i.commandName === '랭킹') await i.editReply({ embeds: [await this.ranking(i.options.getString('기준') ?? '승률', i.options.getString('기간') ?? 'month')] });
      else if (i.commandName === '최근') {
        const { embeds, puuids } = await this.recent(i.options.getInteger('판수') ?? 3);
        await i.editReply({ embeds, ...(await this.linkPrompt(puuids, embeds[embeds.length - 1])) });
      }
    } catch (e) {
      this.logger.warn(`명령어 실패 /${i.commandName}: ${(e as Error).message}`);
      await i.editReply('잠시 뒤 다시 시도해 주세요.').catch(() => undefined);
    }
  }

  // 통계 계산은 무겁다 — 명령마다 새로 계산하면 봇이 멈춰 디스코드 응답 제한(3초)을 넘긴다. 기간별로 잠깐 담아 둔다
  private cache = new Map<string, { at: number; data: Promise<Awaited<ReturnType<ScrimStatsService['summary']>>> }>();
  private summary(period: string) {
    const hit = this.cache.get(period);
    if (hit && Date.now() - hit.at < 5 * 60_000) return hit.data;
    const data = this.stats.summary(period === 'all' ? undefined : period);
    data.catch(() => this.cache.delete(period));
    this.cache.set(period, { at: Date.now(), data });
    return data;
  }

  /** 디스코드에 보일 회원 — 회원 연결된 사람 중 나가지 않은 사람 */
  private async people(period: string) {
    const s = await this.summary(period);
    const left = new Set((await this.prisma.member.findMany({ where: { status: 'LEFT' }, select: { id: true } })).map((m) => m.id));
    return s.players.filter((p) => p.memberId != null && !left.has(p.memberId) && p.games > 0);
  }

  private async autocomplete(i: AutocompleteInteraction) {
    // 자동완성은 글자마다 불린다 — 통계 대신 회원 명단(가벼운 조회)으로
    const q = i.options.getFocused().trim();
    const list = await this.prisma.member.findMany({
      where: { status: { not: 'LEFT' }, lolAccounts: { some: {} }, ...(q ? { name: { contains: q } } : {}) },
      select: { name: true }, orderBy: { name: 'asc' }, take: 25,
    });
    await i.respond(list.map((m) => ({ name: m.name, value: m.name })));
  }

  private async record(name: string, period: string) {
    const p = (await this.people(period)).find((x) => x.name === name.trim());
    if (!p) {
      return brand(new EmbedBuilder()).setColor(BRAND).setTitle(`🔎 ${name}`)
        .setDescription(`${PERIOD[period] ?? ''} 내전 기록이 없어요.\n롤 계정이 회원과 연결 안 됐다면 \`/계정연결\` 로 연결해 주세요.`);
    }
    const champs = await this.champInfo();
    const g = Math.max(p.games, 1);
    const lanes = Object.entries(p.positions as Record<string, { games: number; wins: number; winRate: number }>)
      .filter(([, v]) => v.games > 0)
      .sort((a, b) => b[1].games - a[1].games)
      .map(([pos, v]) => `${LANE_ICON[pos] ?? pos}　${v.games}판 · ${v.winRate}%`).join('\n');
    const most = (p.champions as { championId: number; games: number; wins: number }[]).slice(0, 3);
    const champLines = most.map((c, i) => `${['①', '②', '③'][i]} ${champs[c.championId]?.name ?? c.championId}　${c.games}판 ${c.wins}승`).join('\n');
    const form = p.recentForm.split('').map((x: string) => (x === 'W' ? '🟦' : '🟥')).join('');
    const e = brand(new EmbedBuilder(), `🟦 승 · 🟥 패 · 왼쪽이 최근 · ${SITE}`)
      .setTitle(`📋 ${p.name}`)
      .setColor(p.winRate >= 50 ? BLUE : RED)
      .setDescription(`**${PERIOD[period]}**　${p.games}전 ${p.wins}승 ${p.games - p.wins}패\n${bar(p.winRate)}　**${p.winRate}%**`)
      .addFields(
        { name: 'KDA', value: `**${p.kda}**\n${(p.kills / g).toFixed(1)} / ${(p.deaths / g).toFixed(1)} / ${(p.assists / g).toFixed(1)}`, inline: true },
        { name: 'MVP', value: `**${p.mvp}회**`, inline: true },
        { name: '솔랭', value: p.soloTier ? `**${p.soloTier}**` : '-', inline: true },
        { name: '최근 10판', value: form || '-' },
        { name: '라인', value: lanes || '-', inline: true },
        { name: '많이 한 챔피언', value: champLines || '-', inline: true },
      );
    const icon = most[0] && champs[most[0].championId]?.icon;
    if (icon) e.setThumbnail(icon);
    return e;
  }

  private async ranking(by: string, period: string) {
    const list = await this.people(period);
    const key: Record<string, (p: (typeof list)[number]) => number> = { 승률: (p) => p.winRate, 판수: (p) => p.games, KDA: (p) => p.kda, MVP: (p) => p.mvp };
    const f = key[by] ?? key['승률'];
    const pool = by === '승률' || by === 'KDA' ? list.filter((p) => p.games >= MIN_RANK_GAMES) : list;
    const top = [...pool].sort((a, b) => f(b) - f(a) || b.games - a.games).slice(0, 10);
    const medal = ['🥇', '🥈', '🥉'];
    const val = (p: (typeof list)[number]) =>
      by === '판수' ? `${p.games}판` : by === 'KDA' ? `KDA ${p.kda}` : by === 'MVP' ? `MVP ${p.mvp}회` : `${p.winRate}%`;
    const rows = top.map((p, n) => {
      const sub = `\`${p.games}전 ${p.wins}승\``;
      return n < 3 ? `${medal[n]} **${p.name}**　**${val(p)}**　${sub}` : `\`${String(n + 1).padStart(2)}\`　${p.name}　${val(p)}　${sub}`;
    });
    // 1~3위와 나머지 사이를 한 줄 띄워 단상처럼
    if (rows.length > 3) rows.splice(3, 0, '');
    return brand(new EmbedBuilder(), (by === '승률' || by === 'KDA' ? `${MIN_RANK_GAMES}판 이상 뛴 회원만 · ` : '') + SITE)
      .setTitle(`🏆 ${PERIOD[period]} ${by} 순위`)
      .setColor(GOLD)
      .setDescription(rows.length ? rows.join('\n') : '아직 기록이 없어요.');
  }

  private async recent(n: number) {
    const { rows } = await this.stats.matchList({ page: 1, size: n });
    const ids = rows.map((m) => m.id);
    const puuids = (await this.prisma.scrimPlayer.findMany({ where: { matchId: { in: ids } }, select: { puuid: true } })).map((p) => p.puuid);
    const champs = await this.champInfo();
    const kst = (d: Date) => {
      const t = new Date(new Date(d).getTime() + 9 * 3600_000);
      return `${t.getUTCMonth() + 1}월 ${t.getUTCDate()}일 ${String(t.getUTCHours()).padStart(2, '0')}:${String(t.getUTCMinutes()).padStart(2, '0')}`;
    };
    // 판마다 카드 한 장 (진영 색) — 첫 카드에만 머리말
    const embeds = rows.map((m, i) => {
      const side = (s: string) => m.players.filter((p) => p.side === s)
        .sort((a, b) => LANE_ORDER.indexOf(a.position ?? '') - LANE_ORDER.indexOf(b.position ?? ''))
        .map((p) => `${LANE_ICON[p.position ?? ''] ?? ''}　${p.mvp ? '⭐' : ''}${p.name} · ${champs[p.championId]?.name ?? ''} ${kda(p.kills, p.deaths, p.assists)}`).join('\n');
      const blueWin = m.blueWin;
      const mvp = m.players.find((p) => p.mvp);
      const e = new EmbedBuilder()
        .setColor(blueWin ? BLUE : RED)
        .setTitle(`${blueWin ? '🔵 블루 승리' : '🔴 레드 승리'}`)
        .setDescription(`🗓 ${kst(m.playedAt)}　⏱ ${Math.round(m.durationSec / 60)}분`)
        .addFields(
          { name: `🔵 블루${blueWin ? ' 🏆' : ''}`, value: side('BLUE') || '-', inline: true },
          { name: `🔴 레드${blueWin ? '' : ' 🏆'}`, value: side('RED') || '-', inline: true },
        );
      const icon = mvp && champs[mvp.championId]?.icon;
      if (icon) e.setThumbnail(icon);
      if (i === 0) e.setAuthor({ name: `롤부기 내전 · 최근 ${rows.length}판` });
      if (i === rows.length - 1) e.setFooter({ text: `⭐ MVP · ${SITE}` });
      return e;
    });
    if (!embeds.length) embeds.push(brand(new EmbedBuilder()).setColor(BRAND).setDescription('아직 기록이 없어요.'));
    return { embeds, puuids };
  }

  // ───────── 계정 연결 (본인이 직접) ─────────
  // 아직 아무 회원에게도 연결 안 된 계정만 연결할 수 있다 — 남의 계정을 가로채지 못하게.
  // 잘못 연결되면 운영진이 회원 화면에서 푼다. 연결할 때마다 채널 알림 + 활동 기록

  /** 이 판들에 회원 연결 안 된 우리 모임 계정이 있으면 꼬리말과 「내 계정 연결하기」 버튼 */
  private async linkPrompt(puuids: string[], embed: EmbedBuilder) {
    const loose = await this.prisma.lolAccount.findMany({
      where: { puuid: { in: [...new Set(puuids)] }, memberId: null, departed: false, inGroup: true },
      select: { riotName: true, riotTag: true },
    });
    if (!loose.length) return {};
    embed.setFooter({ text: `회원 연결 안 된 계정: ${loose.map((a) => `${a.riotName}#${a.riotTag}`).join(', ')} — 본인이면 아래 버튼으로 연결해 주세요` });
    const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder().setCustomId(LINK_BUTTON).setLabel('내 계정 연결하기').setStyle(ButtonStyle.Primary).setEmoji('🔗'),
    );
    return { components: [row] };
  }

  private linkModal() {
    const riot = new TextInputBuilder().setCustomId('riot').setLabel('롤 아이디 (이름#태그)').setPlaceholder('예: 신진자동차운전전문학원#베테랑')
      .setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(40);
    const name = new TextInputBuilder().setCustomId('name').setLabel('롤부기 회원 이름').setPlaceholder('예: 홍길동')
      .setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(20);
    return new ModalBuilder().setCustomId(LINK_MODAL).setTitle('롤 계정 연결').addComponents(
      new ActionRowBuilder<TextInputBuilder>().addComponents(riot),
      new ActionRowBuilder<TextInputBuilder>().addComponents(name),
    );
  }

  private async linkSubmit(i: ModalSubmitInteraction) {
    const reply = (content: string) => i.reply({ content, flags: MessageFlags.Ephemeral }).catch(() => undefined);
    try {
      const [rn, rt] = i.fields.getTextInputValue('riot').split('#');
      const name = i.fields.getTextInputValue('name').trim();
      const accounts = (await this.prisma.lolAccount.findMany({ select: { puuid: true, riotName: true, riotTag: true, memberId: true } }))
        .filter((a) => norm(a.riotName) === norm(rn ?? '') && (!rt?.trim() || norm(a.riotTag) === norm(rt)));
      if (accounts.length === 0) return void reply('그 롤 아이디는 아직 롤부기 내전 기록에 없어요. 철자와 #태그를 확인해 주세요.');
      if (accounts.length > 1) return void reply('같은 이름의 계정이 여러 개예요. #태그까지 넣어 주세요.');
      const acc = accounts[0];
      const member = await this.prisma.member.findFirst({ where: { name, status: { not: 'LEFT' } }, select: { id: true, name: true } });
      if (!member) return void reply(`롤부기 회원 중에 「${name}」 이(가) 없어요. 회원 명단의 이름 그대로 넣어 주세요.`);
      if (acc.memberId === member.id) return void reply('이미 연결돼 있어요.');
      if (acc.memberId != null) return void reply('이 계정은 다른 회원에게 연결돼 있어요. 운영진에게 말해 주세요.');
      // 확인과 저장 사이에 다른 사람이 먼저 연결했으면 덮어쓰지 않는다
      const done = await this.prisma.lolAccount.updateMany({ where: { puuid: acc.puuid, memberId: null }, data: { memberId: member.id, departed: false } });
      if (!done.count) return void reply('방금 다른 사람이 연결했어요. 운영진에게 말해 주세요.');
      await syncMemberProfile(this.prisma, member.id);
      const riotId = `${acc.riotName}#${acc.riotTag}`;
      await this.prisma.auditLog.create({
        data: {
          actorName: `디스코드 ${i.user.username}`, actorRole: 'DISCORD', method: 'PATCH', path: `/discord/link/${acc.puuid}`,
          resource: 'lol-account', action: 'UPDATE', body: JSON.stringify({ riotId, member: member.name, discordId: i.user.id }), statusCode: 200,
        },
      });
      this.logger.log(`디스코드 계정 연결: ${riotId} → ${member.name} (${i.user.username})`);
      await reply(`🔗 **${riotId}** 을(를) **${member.name}** 님에게 연결했어요. 통계에 바로 반영돼요.`);
      const ch = await this.channel();
      if (ch && ch.id !== i.channelId) await ch.send(`🔗 ${member.name} ← ${riotId} (디스코드 ${i.user.username} 님이 연결)`).catch(() => undefined);
      else if (i.channel?.isSendable()) await i.channel.send(`🔗 ${member.name} ← ${riotId} (디스코드 ${i.user.username} 님이 연결)`).catch(() => undefined);
    } catch (e) {
      this.logger.warn(`계정 연결 실패: ${(e as Error).message}`);
      await reply('잠시 뒤 다시 시도해 주세요.');
    }
  }

  private async champInfo(): Promise<Record<number, { name: string; icon: string }>> {
    try {
      const { champions } = (await this.stats.champions()) as { champions: Record<string, { name: string; icon: string }> };
      return Object.fromEntries(Object.entries(champions).map(([k, v]) => [Number(k), v]));
    } catch {
      return {}; // 챔피언 이름·그림을 못 받아도 나머지는 보여 준다
    }
  }

  // ───────── 건의사항 알림 (DM) ─────────

  private async dm(discordUserId: string, embed: EmbedBuilder): Promise<boolean> {
    try {
      const user = await this.client!.users.fetch(discordUserId);
      await user.send({ embeds: [embed] });
      return true;
    } catch (e) {
      this.logger.warn(`DM 실패 (${discordUserId}): ${(e as Error).message}`);
      return false;
    }
  }

  private static cut(s: string, n: number) { return s.length > n ? `${s.slice(0, n - 1)}…` : s; }

  /** 새 건의 — 받을 권한(roles)의 관리자 중 디스코드 ID 를 등록한 사람에게 (쓴 사람 제외) */
  async notifyFeedbackNew(f: { id: number; title: string | null; body: string; author: string; roles: string[]; exceptId: number }) {
    if (!this.client?.isReady()) return;
    const to = await this.prisma.admin.findMany({
      where: { role: { in: f.roles }, discordUserId: { not: null }, id: { not: f.exceptId } },
      select: { discordUserId: true },
    });
    if (to.length === 0) return;
    const embed = new EmbedBuilder()
      .setTitle(`💬 새 건의 — ${DiscordService.cut(f.title || f.body.split('\n')[0], 60)}`)
      .setColor(GOLD)
      .setDescription(DiscordService.cut(f.body, 600))
      .setFooter({ text: `${f.author} · 건의 #${f.id} · ${SITE}/feedback` });
    for (const a of to) await this.dm(a.discordUserId!, embed);
  }

  /** 답변·상태 변경 — 쓴 사람이 디스코드 ID 를 등록했으면 DM */
  async notifyFeedbackAnswer(f: { id: number; title: string | null; body: string; status: string; reply: string | null; by: string; to: string | null }) {
    if (!this.client?.isReady() || !f.to) return;
    const embed = new EmbedBuilder()
      .setTitle(`📮 건의가 「${f.status}」 상태가 됐어요`)
      .setColor(BRAND)
      .setDescription([
        `**${DiscordService.cut(f.title || f.body.split('\n')[0], 60)}**`,
        f.reply ? `\n${DiscordService.cut(f.reply, 600)}` : null,
      ].filter(Boolean).join('\n'))
      .setFooter({ text: `${f.by} · 건의 #${f.id} · ${SITE}/feedback` });
    await this.dm(f.to, embed);
  }

  // ───────── 가입 요청 알림 (SUPER 에게 DM) ─────────

  /** 가입 요청이 생기면 discordUserId 가 등록된 SUPER 들에게 DM. 승인/거절 버튼 포함. */
  async notifyAccessRequest(req: { id: number; email: string | null; username: string | null; name: string | null; memberName: string | null }) {
    if (!this.client?.isReady()) return;
    const supers = await this.prisma.admin.findMany({
      where: { role: 'SUPER', discordUserId: { not: null } },
      select: { id: true, discordUserId: true },
    });
    if (supers.length === 0) return;
    const embed = new EmbedBuilder()
      .setTitle('🆕 가입 요청')
      .setColor(0xf59e0b)
      .setDescription([
        `**${req.name ?? '(이름 미입력)'}**`,
        req.email ? `이메일: ${req.email}` : null,
        req.username ? `아이디: \`${req.username}\`` : null,
        req.memberName ? `회원 매핑 요청: **${req.memberName}**` : '회원 매핑: 없음',
      ].filter(Boolean).join('\n'))
      .setFooter({ text: `요청 #${req.id} · ${SITE}` });
    const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder().setCustomId(`req:approve:USER:${req.id}`).setLabel('USER 승인').setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId(`req:approve:ADMIN:${req.id}`).setLabel('ADMIN 승인').setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId(`req:reject:${req.id}`).setLabel('거절').setStyle(ButtonStyle.Danger),
    );
    for (const s of supers) {
      try {
        const user = await this.client.users.fetch(s.discordUserId!);
        await user.send({ embeds: [embed], components: [row] });
      } catch (e) {
        this.logger.warn(`DM 실패 (admin ${s.id}): ${(e as Error).message}`);
      }
    }
  }

  /** 버튼 interaction 처리: req:approve:ROLE:ID / req:reject:ID */
  private async handleAccessReqButton(i: import('discord.js').ButtonInteraction) {
    const parts = i.customId.split(':'); // ['req', 'approve'|'reject', ...]
    const kind = parts[1];
    try {
      if (kind === 'approve') {
        const role = parts[2], reqId = Number(parts[3]);
        if (!['USER', 'ADMIN'].includes(role) || !Number.isFinite(reqId)) return void i.reply({ content: '잘못된 요청', flags: MessageFlags.Ephemeral });
        await i.deferUpdate();
        const r = await this.prisma.accessRequest.findUnique({ where: { id: reqId } });
        if (!r) return void i.editReply({ content: '요청을 찾을 수 없습니다', embeds: [], components: [] });
        if (r.status !== 'PENDING') return void i.editReply({ content: `이미 처리됨 (${r.status})`, embeds: [], components: [] });
        // 승인 로직을 여기서 직접 수행 (service 재사용은 모듈 순환을 피하기 위해 간소 복제)
        await this.approveFromDiscord(reqId, role as 'USER' | 'ADMIN', i.user.username);
        await i.editReply({ content: `✅ 요청 #${reqId} → ${role} 승인됨`, embeds: [], components: [] });
      } else if (kind === 'reject') {
        const reqId = Number(parts[2]);
        if (!Number.isFinite(reqId)) return void i.reply({ content: '잘못된 요청', flags: MessageFlags.Ephemeral });
        await i.deferUpdate();
        const r = await this.prisma.accessRequest.findUnique({ where: { id: reqId } });
        if (!r) return void i.editReply({ content: '요청을 찾을 수 없습니다', embeds: [], components: [] });
        if (r.status !== 'PENDING') return void i.editReply({ content: `이미 처리됨 (${r.status})`, embeds: [], components: [] });
        await this.prisma.accessRequest.update({
          where: { id: reqId },
          data: { status: 'REJECTED', respondedAt: new Date(), note: `디스코드에서 ${i.user.username} 이 거절` },
        });
        await i.editReply({ content: `🚫 요청 #${reqId} 거절됨`, embeds: [], components: [] });
      }
    } catch (e) {
      this.logger.warn(`가입 버튼 처리 실패: ${(e as Error).message}`);
    }
  }

  /** AccessRequestsService.approve 와 동일 로직 — 모듈 순환을 피하려 간단 복제 */
  private async approveFromDiscord(reqId: number, role: 'USER' | 'ADMIN', discordActor: string) {
    const bcrypt = await import('bcryptjs');
    const crypto = await import('crypto');
    const req = await this.prisma.accessRequest.findUnique({ where: { id: reqId } });
    if (!req || req.status !== 'PENDING') return;
    let admin = req.email
      ? await this.prisma.admin.findUnique({ where: { email: req.email } })
      : null;
    if (!admin && req.username) {
      admin = await this.prisma.admin.findUnique({ where: { username: req.username } });
    }
    if (!admin) {
      let username = req.username ?? (req.email ? req.email.split('@')[0].replace(/[^a-z0-9_.-]/gi, '').toLowerCase() : 'user');
      if (!req.username) {
        let suffix = 0;
        while (await this.prisma.admin.findUnique({ where: { username } })) {
          suffix += 1;
          username = `${username.replace(/\d+$/, '')}${suffix}`;
        }
      }
      const passwordHash = req.passwordHash ?? await bcrypt.hash(crypto.randomBytes(24).toString('base64url'), 10);
      let memberIdForAdmin: number | null = null;
      if (req.memberId) {
        const taken = await this.prisma.admin.findUnique({ where: { memberId: req.memberId }, select: { id: true } });
        if (!taken) memberIdForAdmin = req.memberId;
      }
      admin = await this.prisma.admin.create({
        data: {
          username, email: req.email, passwordHash, name: req.name, avatarUrl: req.avatarUrl, role,
          memberId: memberIdForAdmin,
        },
      });
    }
    await this.prisma.accessRequest.update({
      where: { id: reqId },
      data: { status: 'APPROVED', respondedAt: new Date(), note: `디스코드에서 ${discordActor} 이 ${role} 로 승인` },
    });
  }

}
