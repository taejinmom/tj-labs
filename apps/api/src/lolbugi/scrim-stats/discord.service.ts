import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  ActionRowBuilder, ApplicationCommandOptionType, AutocompleteInteraction, ButtonBuilder, ButtonStyle, ChatInputCommandInteraction,
  Client, EmbedBuilder, Events, LabelBuilder, StringSelectMenuBuilder, StringSelectMenuOptionBuilder, GatewayIntentBits, type GuildMember, type PartialGuildMember, MessageFlags, ModalBuilder, type ModalSubmitInteraction,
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
// 롤부기 서버 운영진 채널 — 설정에서 바꿀 수 있다 (2026-12-23 박태진)
const DEFAULT_OPS_CHANNEL = '1585072175080284272';
// 새로 들어온 사람에게 회원 등록 버튼을 띄울 환영 채널 — 설정에서 바꿀 수 있다 (2026-12-24 박태진, 우선 테스트 채널)
const DEFAULT_WELCOME_CHANNEL = '1585518154170372195';
const APPLY_BUTTON = 'apply', APPLY_MODAL = 'apply-modal', APPLY_RETRY = 'apply-retry';
const LANE_KR: Record<string, string> = { TOP: '탑', JUNGLE: '정글', MID: '미드', BOT: '원딜', SUPPORT: '서폿' };
const LANE_CHOICES = Object.entries(LANE_KR).map(([value, name]) => ({ name, value }));
const MBTI_CHOICES = ['ISTJ', 'ISFJ', 'INFJ', 'INTJ', 'ISTP', 'ISFP', 'INFP', 'INTP', 'ESTP', 'ESFP', 'ENFP', 'ENTP', 'ESTJ', 'ESFJ', 'ENFJ', 'ENTJ'].map((v) => ({ name: v, value: v }));
const PEAK_TIERS = ['챌린저', '그랜드마스터', '마스터', ...['다이아', '에메랄드', '플래티넘', '골드', '실버', '브론즈', '아이언'].flatMap((b) => [1, 2, 3, 4].map((d) => `${b}${d}`))];
// 둘 다 설정 화면 스위치 — 기본은 꺼짐 (2026-12-24 박태진)
const WELCOME_KEY = 'discord.welcomeEnabled', APPLY_KEY = 'memberApply.enabled';
// 서버에 들어오면 바로 「모임원」 역할 — 기본 켜짐 (2026-12-24 박태진)
const JOIN_ROLE_KEY = 'discord.joinRoleEnabled';
// 승인되면 주는 디스코드 역할 — 롤부기 서버 「모임원」. 설정 discord.memberRoleId 로 바꿀 수 있다 (2026-12-24 박태진)
const DEFAULT_MEMBER_ROLE = '1543903552437616680';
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
  {
    // 간편 = 바로 쓰는 최소 항목 / 정식 = 회원 정보 전부 (이미 회원이면 내 정보 채우기) — 2026-12-24 박태진
    name: '회원등록', description: '롤부기 회원 등록 신청',
    options: [
      {
        type: ApplicationCommandOptionType.Subcommand, name: '간편', description: '이름 · 롤 아이디 · 라인만 (현재 티어는 자동)',
        options: [
          { type: ApplicationCommandOptionType.String, name: '이름', description: '소모임에서 쓰는 이름', required: true, max_length: 20 },
          { type: ApplicationCommandOptionType.String, name: '롤아이디', description: '이름#태그 (예: 홍길동#KR1) — #태그까지 치면 바로 확인', required: true, max_length: 40, autocomplete: true },
          { type: ApplicationCommandOptionType.String, name: '주라인', description: '주 라인', choices: LANE_CHOICES },
          { type: ApplicationCommandOptionType.String, name: '부라인', description: '부 라인', choices: LANE_CHOICES },
        ],
      },
      {
        type: ApplicationCommandOptionType.Subcommand, name: '정식', description: '회원 정보 전부 — 이미 회원이면 내 정보를 채워요',
        options: [
          { type: ApplicationCommandOptionType.String, name: '이름', description: '처음 등록할 때 필요 (회원은 비워도 돼요)', max_length: 20 },
          { type: ApplicationCommandOptionType.String, name: '롤아이디', description: '이름#태그 — 처음 등록할 때 필요 (#태그까지 치면 바로 확인)', max_length: 40, autocomplete: true },
          { type: ApplicationCommandOptionType.String, name: '주라인', description: '주 라인', choices: LANE_CHOICES },
          { type: ApplicationCommandOptionType.String, name: '부라인', description: '부 라인', choices: LANE_CHOICES },
          { type: ApplicationCommandOptionType.Integer, name: '출생연도', description: '예: 1995', min_value: 1950, max_value: 2020 },
          { type: ApplicationCommandOptionType.String, name: '최고티어', description: '가장 높았던 티어 (치면 목록이 나와요)', autocomplete: true, max_length: 20 },
          { type: ApplicationCommandOptionType.String, name: '거주지', description: '예: 서울 강남', max_length: 30 },
          { type: ApplicationCommandOptionType.String, name: 'mbti', description: 'MBTI', choices: MBTI_CHOICES },
        ],
      },
    ],
  },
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
      opsChannelId: await this.opsChannelId(),
      welcomeChannelId: await this.welcomeChannelId(),
      welcomeEnabled: await this.flag(WELCOME_KEY),
      applyEnabled: await this.flag(APPLY_KEY),
      joinRoleEnabled: await this.flag(JOIN_ROLE_KEY, true),
      memberIntent: this.memberIntent,
      hasToken: !!this.config.get<string>('DISCORD_BOT_TOKEN'),
      botReady: !!this.client?.isReady(),
    };
  }

  private async flag(key: string, fallback = false) {
    const row = await this.prisma.appSetting.findUnique({ where: { key } }).catch(() => null);
    return row ? row.value === 'true' : fallback;
  }

  private async setFlag(key: string, on: boolean) {
    await this.prisma.appSetting.upsert({ where: { key }, create: { key, value: String(on) }, update: { value: String(on) } });
  }

  async updateConfig(opts: { enabled?: boolean; channelId?: string; opsChannelId?: string; welcomeChannelId?: string; welcomeEnabled?: boolean; applyEnabled?: boolean; joinRoleEnabled?: boolean }) {
    if (opts.joinRoleEnabled !== undefined) await this.setFlag(JOIN_ROLE_KEY, opts.joinRoleEnabled);
    if (opts.welcomeEnabled !== undefined) await this.setFlag(WELCOME_KEY, opts.welcomeEnabled);
    if (opts.applyEnabled !== undefined) await this.setFlag(APPLY_KEY, opts.applyEnabled);
    if (opts.opsChannelId !== undefined) await this.setOpsChannelId(opts.opsChannelId);
    if (opts.welcomeChannelId !== undefined) {
      const id = (opts.welcomeChannelId || '').trim();
      if (id) await this.prisma.appSetting.upsert({ where: { key: 'discord.welcomeChannelId' }, create: { key: 'discord.welcomeChannelId', value: id }, update: { value: id } });
      else await this.prisma.appSetting.deleteMany({ where: { key: 'discord.welcomeChannelId' } });
      void this.recordBaseline().catch(() => undefined);
    }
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
    this.start(token, true);
  }

  /** 서버 입장을 알 수 있는지 — 디스코드 개발자 포털에서 「Server Members Intent」를 켜야 true */
  memberIntent = false;

  // 입장 알림(GuildMembers)은 포털에서 켜야 받을 수 있다. 안 켜져 있으면 로그인이 거절되므로 그때는 빼고 다시 켠다
  private start(token: string, withMembers: boolean) {
    const intents = withMembers ? [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMembers] : [GatewayIntentBits.Guilds];
    const client = new Client({ intents });
    client.once(Events.ClientReady, async (c) => {
      this.memberIntent = withMembers;
      if (withMembers) void this.recordBaseline().catch((e) => this.logger.warn(`입장 기록 시작 실패: ${(e as Error).message}`));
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
      if (i.isAutocomplete() && i.commandName === '회원등록') void this.peakAutocomplete(i).catch(() => undefined);
      else if (i.isAutocomplete()) void this.autocomplete(i).catch(() => undefined);
      else if (i.isChatInputCommand() && i.commandName === '계정연결') void i.showModal(this.linkModal()).catch((e) => this.logger.warn(`계정연결 입력창 실패: ${(e as Error).message}`));
      else if (i.isChatInputCommand() && i.commandName === '회원등록') void this.registerCommand(i);
      else if (i.isButton() && i.customId === APPLY_RETRY) void i.showModal(this.applyModal(this.lastApply.get(i.user.id))).catch((e) => this.logger.warn(`다시 입력 실패: ${(e as Error).message}`));
      else if (i.isButton() && (i.customId === APPLY_BUTTON || i.customId.startsWith(`${APPLY_BUTTON}:`))) void this.applyButton(i).catch((e) => this.logger.warn(`회원 등록 버튼 실패: ${(e as Error).message}`));
      else if (i.isButton() && i.customId.startsWith('app:')) void this.handleApplicationButton(i).catch((e) => this.logger.warn(`신청 승인 버튼 실패: ${(e as Error).message}`));
      else if (i.isModalSubmit() && i.customId === APPLY_MODAL) void this.applySubmit(i);
      // 사용법은 물어본 사람에게만 보인다 (채널을 어지럽히지 않게)
      else if (i.isChatInputCommand() && i.commandName === '사용법') void i.reply({ embeds: [this.help()], flags: MessageFlags.Ephemeral }).catch(() => undefined);
      else if (i.isChatInputCommand()) void this.command(i);
      else if (i.isButton() && i.customId === LINK_BUTTON) void i.showModal(this.linkModal()).catch(() => undefined);
      else if (i.isButton() && i.customId.startsWith('req:')) void this.handleAccessReqButton(i).catch(() => undefined);
      else if (i.isModalSubmit() && i.customId === LINK_MODAL) void this.linkSubmit(i);
    });
    client.on(Events.GuildMemberAdd, (m) => void this.onJoin(m).catch((e) => this.logger.warn(`입장 처리 실패: ${(e as Error).message}`)));
    client.on(Events.GuildMemberRemove, (m) => void this.onLeave(m).catch(() => undefined));
    client.on(Events.Error, (e) => this.logger.warn(`디스코드 오류: ${e.message}`));
    this.client = client;
    // 로그인 실패(토큰 오류·네트워크)로 API 전체가 죽지 않게 기다리지 않는다
    client.login(token).catch((e) => {
      const msg = (e as Error).message;
      this.client = null;
      if (withMembers && /disallowed intents/i.test(msg)) {
        this.logger.warn('서버 입장 알림이 꺼져 있습니다 — 디스코드 개발자 포털 → Bot → Server Members Intent 를 켜면 신규 입장을 알 수 있어요. 입장 알림 없이 켭니다');
        void client.destroy().catch(() => undefined);
        this.start(token, false);
        return;
      }
      this.logger.warn(`디스코드 로그인 실패: ${msg}`);
    });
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

  // ───────── 가입 요청 — 운영진 채널 (2026-12-23 박태진: DM 대신 운영진 채널에 신청·결과를 올린다) ─────────

  /** 가입 승인·거절을 실제로 처리하는 쪽 (AccessRequestsService 가 켜질 때 등록 — 모듈 순환을 피하려고) */
  private reqHandler: {
    approve: (id: number, approverId: number) => Promise<unknown>;
    reject: (id: number, approverId: number, note?: string) => Promise<unknown>;
  } | null = null;
  setAccessRequestHandler(h: NonNullable<DiscordService['reqHandler']>) {
    this.reqHandler = h;
  }

  private async opsChannelId(): Promise<string> {
    const row = await this.prisma.appSetting.findUnique({ where: { key: 'discord.opsChannelId' } }).catch(() => null);
    return row?.value || DEFAULT_OPS_CHANNEL;
  }

  private async opsChannel(): Promise<SendableChannels | null> {
    if (!this.client?.isReady()) return null;
    const ch = await this.client.channels.fetch(await this.opsChannelId()).catch(() => null);
    return ch?.isSendable() ? ch : null;
  }

  async getOpsChannelId() {
    return this.opsChannelId();
  }

  async setOpsChannelId(v: string) {
    const id = (v || '').trim();
    if (id) await this.prisma.appSetting.upsert({ where: { key: 'discord.opsChannelId' }, create: { key: 'discord.opsChannelId', value: id }, update: { value: id } });
    else await this.prisma.appSetting.deleteMany({ where: { key: 'discord.opsChannelId' } });
  }

  /** 가입 신청이 오면 운영진 채널에 — 회원 명단에 없는 사람이면 따로 표시. 버튼: 일반 사용자로 승인 / 거절 */
  async notifyAccessRequest(req: { id: number; email: string | null; username: string | null; name: string | null; memberName: string | null; notInRoster: boolean }) {
    const ch = await this.opsChannel();
    if (!ch) return;
    const embed = new EmbedBuilder()
      .setTitle('🆕 가입 신청')
      .setColor(req.notInRoster ? 0xef4444 : 0xf59e0b)
      .setDescription([
        `**${req.name ?? '(이름 없음)'}**`,
        req.username ? `아이디: \`${req.username}\`` : null,
        req.email ? '구글 로그인으로 신청' : null,
        req.memberName ? `고른 회원: **${req.memberName}**` : null,
        req.notInRoster ? '⚠️ **회원 명단에 없습니다 — 소모임 가입 여부를 확인해 주세요**' : null,
      ].filter(Boolean).join('\n'))
      .setFooter({ text: `신청 #${req.id} · 승인은 운영진 누구나 · ${SITE}/lolbugi/admin/access-requests` });
    const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder().setCustomId(`req:approve:USER:${req.id}`).setLabel('일반 사용자로 승인').setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId(`req:reject:${req.id}`).setLabel('거절').setStyle(ButtonStyle.Danger),
    );
    try {
      const msg = await ch.send({ embeds: [embed], components: [row] });
      await this.prisma.appSetting.upsert({
        where: { key: `discord.reqMsg.${req.id}` },
        create: { key: `discord.reqMsg.${req.id}`, value: `${msg.channelId}:${msg.id}` },
        update: { value: `${msg.channelId}:${msg.id}` },
      });
    } catch (e) {
      this.logger.warn(`가입 신청 알림 실패: ${(e as Error).message}`);
    }
  }

  /** 승인·거절 결과 — 신청 글의 버튼을 내리고, 그 글에 답글로 결과를 단다 (사이트·디스코드 어디서 처리해도) */
  /** 운영진 채널에 한 줄 알림 */
  async notifyOps(text: string) {
    if (!this.client?.isReady()) return;
    try {
      const ch = await this.opsChannel();
      await ch?.send(text);
    } catch (e) {
      this.logger.warn(`운영진 알림 실패: ${(e as Error).message}`);
    }
  }

  async notifyAccessResult(reqId: number, text: string) {
    if (!this.client?.isReady()) return;
    const key = `discord.reqMsg.${reqId}`;
    const saved = await this.prisma.appSetting.findUnique({ where: { key } }).catch(() => null);
    try {
      if (saved?.value) {
        const [channelId, messageId] = saved.value.split(':');
        const ch = await this.client.channels.fetch(channelId).catch(() => null);
        const msg = ch && 'messages' in ch ? await ch.messages.fetch(messageId).catch(() => null) : null;
        if (msg) {
          await msg.edit({ components: [] }).catch(() => undefined);
          await msg.reply(text);
          await this.prisma.appSetting.deleteMany({ where: { key } });
          return;
        }
      }
      const ch = await this.opsChannel();
      await ch?.send(text);
    } catch (e) {
      this.logger.warn(`가입 결과 알림 실패: ${(e as Error).message}`);
    }
  }

  /** 버튼: req:approve:USER:ID / req:reject:ID — 누른 사람이 디스코드 ID 를 등록한 운영진이어야 한다 */
  private async handleAccessReqButton(i: import('discord.js').ButtonInteraction) {
    const parts = i.customId.split(':');
    const kind = parts[1];
    const reqId = Number(kind === 'approve' ? parts[3] : parts[2]);
    // 3초 안에 답해야 한다 — DB 를 보기 전에 「처리 중」으로 먼저 받는다
    await i.deferReply({ flags: MessageFlags.Ephemeral });
    if (!Number.isFinite(reqId) || !this.reqHandler) return void i.editReply({ content: '처리할 수 없는 요청입니다' });
    const actor = await this.prisma.admin.findFirst({
      where: { discordUserId: i.user.id, role: { in: ['ADMIN', 'SUPER'] } },
      select: { id: true },
    });
    if (!actor) {
      return void i.editReply({ content: '운영진 계정에 디스코드 사용자 ID 가 등록돼 있어야 여기서 처리할 수 있어요. 사이트의 「가입 요청」에서 처리해 주세요.' });
    }
    try {
      if (kind === 'approve') await this.reqHandler.approve(reqId, actor.id);
      else await this.reqHandler.reject(reqId, actor.id, '디스코드에서 거절');
      await i.editReply({ content: kind === 'approve' ? '승인했어요' : '거절했어요' });
    } catch (e) {
      await i.editReply({ content: `처리하지 못했어요 — ${(e as Error).message}` }).catch(() => undefined);
    }
  }

  // ───────── 신규 입장 · 회원 등록 신청 (2026-12-24 박태진) ─────────
  // 디스코드는 「들어왔다」만 알려 주고 재입장 여부는 모른다 → 들어온 사람을 우리가 기록해 처음인지 가린다.
  // 환영 채널에 그 사람을 부르는 글 + 회원 등록 버튼. 버튼은 채널 글이라 모두에게 보이지만 본인만 누를 수 있다.

  private appHandler: {
    enabled: () => Promise<boolean>;
    check: (riotId: string) => Promise<{ found: boolean; riotId?: string; tier?: string | null } | null>;
    full: (input: Record<string, string | number | null | undefined>, who: { id: string; name: string }) => Promise<
      | { mode: 'applied'; name: string; riotId: string; soloTier: string | null }
      | { mode: 'updated'; name: string; changes: string[]; ignored: (string | null)[] }
    >;
    apply: (input: { name: string; riotId: string; mainLane?: string | null; subLane?: string | null }, who: { id: string; name: string }) => Promise<{ name: string; riotId: string; soloTier: string | null }>;
    approve: (id: number, actorId: number) => Promise<unknown>;
    reject: (id: number, actorId: number, note?: string) => Promise<unknown>;
  } | null = null;
  setApplicationHandler(h: NonNullable<DiscordService['appHandler']>) {
    this.appHandler = h;
  }

  private async welcomeChannelId(): Promise<string> {
    const row = await this.prisma.appSetting.findUnique({ where: { key: 'discord.welcomeChannelId' } }).catch(() => null);
    return row?.value || DEFAULT_WELCOME_CHANNEL;
  }

  private async welcomeChannel() {
    if (!this.client?.isReady()) return null;
    const ch = await this.client.channels.fetch(await this.welcomeChannelId()).catch(() => null);
    return ch && ch.isSendable() && 'guild' in ch ? ch : null;
  }

  /** 기록을 시작할 때 이미 서버에 있던 사람은 「기존 인원」으로 — 이후 들어오는 사람만 신규로 잡힌다 */
  private async recordBaseline() {
    if (!this.memberIntent) return;
    const ch = await this.welcomeChannel();
    if (!ch) { this.logger.warn('환영 채널을 볼 수 없어 입장 기록을 시작하지 못했어요 — 봇이 그 서버·채널에 들어가 있는지 확인'); return; }
    const guild = ch.guild;
    if (await this.prisma.discordJoin.count({ where: { guildId: guild.id } })) return;
    const members = await guild.members.fetch();
    const now = new Date();
    for (const m of members.values()) {
      if (m.user.bot) continue;
      const at = m.joinedAt ?? now;
      await this.prisma.discordJoin.create({
        data: { guildId: guild.id, userId: m.id, username: m.displayName || m.user.username, firstJoinedAt: at, lastJoinedAt: at, baseline: true },
      }).catch(() => undefined);
    }
    this.logger.log(`입장 기록 시작 — ${guild.name} 기존 인원 ${members.filter((m) => !m.user.bot).size}명`);
  }

  private async onJoin(m: GuildMember) {
    if (m.user.bot) return;
    const ch = await this.welcomeChannel();
    if (!ch || ch.guild.id !== m.guild.id) return; // 환영 채널이 있는 서버만
    const name = m.displayName || m.user.username;
    const prev = await this.prisma.discordJoin.findUnique({ where: { guildId_userId: { guildId: m.guild.id, userId: m.id } } });
    const now = new Date();
    const row = prev
      ? await this.prisma.discordJoin.update({ where: { guildId_userId: { guildId: m.guild.id, userId: m.id } }, data: { username: name, lastJoinedAt: now, joinCount: { increment: 1 }, leftAt: null } })
      : await this.prisma.discordJoin.create({ data: { guildId: m.guild.id, userId: m.id, username: name, firstJoinedAt: now, lastJoinedAt: now } });
    const member = await this.prisma.member.findFirst({ where: { discordUserId: m.id }, select: { name: true, status: true } });
    const first = !prev;
    const roleNote = (await this.flag(JOIN_ROLE_KEY, true)) ? await this.grantMemberRole(m.id) : null;
    if (roleNote?.startsWith('⚠️')) this.logger.warn(`입장 모임원 부여: ${roleNote}`);
    if (!(await this.flag(WELCOME_KEY))) {
      // 환영 글 꺼짐 — 입장 기록만. 역할을 못 줬으면 운영진은 알아야 한다
      if (roleNote?.startsWith('⚠️')) await (await this.opsChannel())?.send(`${name} 님 입장 — ${roleNote}`).catch(() => undefined);
      return;
    }

    if (member && member.status !== 'LEFT') {
      await ch.send({ content: `👋 <@${m.id}> 님, 다시 오신 걸 환영해요! 롤부기 회원 **${member.name}** 님으로 그대로 이어져요.`, allowedMentions: { users: [m.id] } }).catch(() => undefined);
    } else {
      // 버튼은 들어온 본인만 — 채널 글은 한 사람에게만 보이게 할 수 없어, 버튼에 이름을 넣고 다른 사람이 누르면 본인만 보는 안내 (2026-12-24 박태진)
      const embed = brand(new EmbedBuilder(), `이 버튼은 ${name} 님만 누를 수 있어요 · ${SITE}`)
        .setColor(BRAND)
        .setTitle(first ? `👋 ${name} 님, 롤부기에 오신 걸 환영해요!` : `👋 ${name} 님, 다시 오신 걸 환영해요!`)
        .setDescription([
          '내전 기록을 함께 쌓으려면 **회원 등록**이 필요해요.',
          '1분이면 끝나요!',
          '',
          `**1.** 아래 **[📝 ${name} 님 회원 등록]** 버튼을 눌러요`,
          '**2.** 이름 · 롤 아이디(이름#태그) · 라인을 넣어요',
          '**3.** 운영진이 확인하면 등록 완료!',
          '　　 결과는 디스코드 DM으로 알려 드려요',
        ].join('\n'));
      const row2 = new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder().setCustomId(`${APPLY_BUTTON}:${m.id}`).setLabel(`${name} 님 회원 등록`.slice(0, 80)).setStyle(ButtonStyle.Primary).setEmoji('📝'),
      );
      await ch.send({ content: `<@${m.id}>`, embeds: [embed], components: [row2], allowedMentions: { users: [m.id] } })
        .catch((e) => this.logger.warn(`환영 글 실패: ${(e as Error).message}`));
    }
    const ops = await this.opsChannel();
    await ops?.send(first
      ? `🚪 **${name}** 님이 서버에 처음 들어왔어요${member ? ` (회원 ${member.name})` : ''}${roleNote ? `\n${roleNote}` : ''}`
      : `🚪 **${name}** 님이 다시 들어왔어요 (${row.joinCount}번째)${member ? ` · 회원 ${member.name}` : ''}${roleNote ? `\n${roleNote}` : ''}`).catch(() => undefined);
  }

  private async onLeave(m: GuildMember | PartialGuildMember) {
    await this.prisma.discordJoin.updateMany({ where: { guildId: m.guild.id, userId: m.id }, data: { leftAt: new Date() } });
  }

  // 입력창은 칠 때 조회할 수 없다 — 못 찾으면 「다시 입력하기」로 방금 쓴 내용을 채워 다시 연다 (10분 보관)
  private lastApply = new Map<string, { name: string; riot: string; main: string; sub: string; at: number }>();

  /** 라인 고르기 — 입력창 안의 선택 상자 */
  private laneSelect(id: string, picked: string, placeholder: string) {
    return new StringSelectMenuBuilder().setCustomId(id).setPlaceholder(placeholder).setRequired(false).setMinValues(0).setMaxValues(1)
      .addOptions(LANE_CHOICES.map((c) => new StringSelectMenuOptionBuilder().setLabel(c.name).setValue(c.value).setDefault(c.value === picked)));
  }

  private applyModal(prefill?: { name: string; riot: string; main: string; sub: string; at: number }) {
    const pre = prefill && Date.now() - prefill.at < 10 * 60_000 ? prefill : undefined;
    const name = new TextInputBuilder().setCustomId('name').setPlaceholder('예: 홍길동').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(20);
    const riot = new TextInputBuilder().setCustomId('riot').setPlaceholder('예: 홍길동#KR1').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(40);
    if (pre?.name) name.setValue(pre.name.slice(0, 20));
    if (pre?.riot) riot.setValue(pre.riot.slice(0, 40));
    return new ModalBuilder().setCustomId(APPLY_MODAL).setTitle('📝 롤부기 회원 등록').addLabelComponents(
      new LabelBuilder().setLabel('이름').setDescription('소모임에서 쓰는 이름').setTextInputComponent(name),
      new LabelBuilder().setLabel('롤 아이디').setDescription('롤 클라이언트 오른쪽 위 내 이름 — #태그까지').setTextInputComponent(riot),
      new LabelBuilder().setLabel('주 라인 (선택)').setStringSelectMenuComponent(this.laneSelect('main', pre?.main ?? '', '가장 자신 있는 라인')),
      new LabelBuilder().setLabel('부 라인 (선택)').setStringSelectMenuComponent(this.laneSelect('sub', pre?.sub ?? '', '두 번째로 자신 있는 라인')),
    );
  }

  private async applyButton(i: import('discord.js').ButtonInteraction) {
    const owner = i.customId.split(':')[1];
    if (owner && owner !== i.user.id) {
      return void i.reply({
        embeds: [new EmbedBuilder().setColor(0x94a3b8).setTitle('🙅 이 버튼은 새로 오신 분 전용이에요')
          .setDescription(`<@${owner}> 님이 쓰는 버튼이에요.\n\n회원 등록이 필요하면\n\`/회원등록 간편\`을 써 주세요.`)],
        flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] },
      });
    }
    // 3초 안에 응답해야 한다 — DB 를 보기 전에 입력창부터 띄우고, 신청 받기 꺼짐·이미 회원은 제출할 때 막는다
    await i.showModal(this.applyModal());
  }

  /** 신청이 접수됐을 때 본인에게 보여 주는 카드 */
  private appliedCard(r: { name: string; riotId: string; soloTier?: string | null }, full = false) {
    return new EmbedBuilder().setColor(0x22c55e)
      .setTitle(full ? '✅ 정식 신청이 접수됐어요' : '✅ 신청이 접수됐어요')
      .setDescription([
        `**${r.name}** 님, 신청해 주셔서 고마워요!`,
        '',
        `🎮 롤 아이디 · \`${r.riotId}\``,
        `🏅 솔랭 · ${r.soloTier ?? '기록 없음'}`,
        '',
        '운영진이 확인하면 회원으로 등록돼요.',
        '결과는 **디스코드 DM**으로 알려 드려요.',
        full ? null : '',
        full ? null : '💡 출생연도 · 최고 티어 같은 나머지 정보는',
        full ? null : '　 나중에 `/회원등록 정식`으로 채울 수 있어요.',
      ].filter((x) => x !== null).join('\n'))
      .setFooter({ text: SITE });
  }

  /** 등록하지 못했을 때 본인에게 보여 주는 카드 */
  private failCard(msg: string) {
    return new EmbedBuilder().setColor(0xf59e0b).setTitle('🙏 아직 등록하지 못했어요').setDescription(`${msg}\n\n아래 **[다시 입력하기]**를 누르면\n방금 쓴 내용이 그대로 채워져 있어요.`);
  }

  private errMsg(e: unknown) {
    const res = (e as { response?: { message?: string | string[] } }).response;
    return Array.isArray(res?.message) ? res!.message[0] : res?.message ?? (e as Error).message;
  }

  /** /회원등록 자동완성 — 최고티어는 목록, 롤아이디는 #태그까지 치면 딥롤에서 바로 확인 (3초 안에 답해야 해서 2초까지만 기다림) */
  private async peakAutocomplete(i: AutocompleteInteraction) {
    const f = i.options.getFocused(true);
    const q = String(f.value ?? '').trim();
    if (f.name !== '롤아이디') {
      return void (await i.respond(PEAK_TIERS.filter((t) => !q || t.includes(q)).slice(0, 25).map((t) => ({ name: t, value: t }))));
    }
    const typed = q.slice(0, 100);
    const [n, t] = q.split('#');
    if (!q) return void (await i.respond([]));
    if (!n?.trim() || !t || t.trim().length < 2 || !this.appHandler) {
      return void (await i.respond([{ name: `${typed} — #태그까지 넣으면 바로 확인해요 (예: 홍길동#KR1)`.slice(0, 100), value: typed }]));
    }
    const r = await this.appHandler.check(q);
    const choice = !r
      ? { name: `⏳ ${typed} — 확인이 늦어요. 그대로 내면 다시 확인해요`, value: typed }
      : r.found
        ? { name: `✅ ${r.riotId}${r.tier ? ` · ${r.tier}` : ' · 솔랭 기록 없음'}`, value: r.riotId! }
        : { name: `❌ ${typed} — 찾을 수 없어요. 이름과 #태그를 확인해 주세요`, value: typed };
    await i.respond([{ name: choice.name.slice(0, 100), value: choice.value.slice(0, 100) }]);
  }

  /** /회원등록 간편 · 정식 — 대답은 본인에게만 */
  private async registerCommand(i: ChatInputCommandInteraction) {
    await i.deferReply({ flags: MessageFlags.Ephemeral }).catch(() => undefined);
    const say = (content: string) => i.editReply({ content }).catch(() => undefined);
    if (!this.appHandler) return void say('잠시 뒤 다시 시도해 주세요.');
    const sub = i.options.getSubcommand();
    const who = { id: i.user.id, name: (i.member && 'displayName' in i.member ? i.member.displayName : null) || i.user.username };
    const input = {
      name: i.options.getString('이름'), riotId: i.options.getString('롤아이디'),
      mainLane: i.options.getString('주라인'), subLane: i.options.getString('부라인'),
    };
    try {
      if (sub === '간편') {
        const r = await this.appHandler.apply(input as { name: string; riotId: string }, who);
        return void i.editReply({ embeds: [this.appliedCard(r)] }).catch(() => undefined);
      }
      const r = await this.appHandler.full({
        ...input, birthYear: i.options.getInteger('출생연도'), peakTier: i.options.getString('최고티어'),
        address: i.options.getString('거주지'), mbti: i.options.getString('mbti'),
      }, who);
      if (r.mode === 'applied') {
        return void i.editReply({ embeds: [this.appliedCard(r as { name: string; riotId: string; soloTier?: string | null }, true)] }).catch(() => undefined);
      }
      const ignored = r.ignored.filter(Boolean);
      const card = new EmbedBuilder().setColor(r.changes.length ? 0x22c55e : 0x94a3b8)
        .setTitle(r.changes.length ? `✅ ${r.name} 님 정보를 채웠어요` : `ℹ️ ${r.name} 님 정보는 이미 그대로예요`)
        .setDescription([
          r.changes.length ? r.changes.map((c) => `• ${c}`).join('\n') : '바꾸고 싶은 항목을 넣어서 다시 해 주세요.',
          ignored.length ? `\n${ignored.join(' · ')}는 여기서 바꿀 수 없어요.\n바꾸려면 운영진에게 말해 주세요.` : null,
        ].filter(Boolean).join('\n'));
      await i.editReply({ embeds: [card] }).catch(() => undefined);
    } catch (e) {
      await i.editReply({ embeds: [new EmbedBuilder().setColor(0xf59e0b).setTitle('🙏 아직 등록하지 못했어요').setDescription(this.errMsg(e))] }).catch(() => undefined);
    }
  }

  private async applySubmit(i: ModalSubmitInteraction) {
    await i.deferReply({ flags: MessageFlags.Ephemeral }).catch(() => undefined);
    const say = (content: string) => i.editReply({ content }).catch(() => undefined);
    if (!this.appHandler) return void say('잠시 뒤 다시 시도해 주세요.');
    const pick = (id: string) => { try { return i.fields.getStringSelectValues(id)[0] ?? ''; } catch { return ''; } };
    const raw = { name: i.fields.getTextInputValue('name'), riot: i.fields.getTextInputValue('riot'), main: pick('main'), sub: pick('sub'), at: Date.now() };
    try {
      const existing = await this.prisma.member.findFirst({ where: { discordUserId: i.user.id, status: { not: 'LEFT' } }, select: { name: true } });
      if (existing) {
        return void i.editReply({ embeds: [new EmbedBuilder().setColor(0x94a3b8).setTitle(`ℹ️ ${existing.name} 님은 이미 롤부기 회원이에요`)
          .setDescription('정보를 더 채우려면\n`/회원등록 정식`을 써 주세요.')] }).catch(() => undefined);
      }
      const r = await this.appHandler.apply(
        { name: raw.name, riotId: raw.riot, mainLane: raw.main || undefined, subLane: raw.sub || undefined },
        { id: i.user.id, name: (i.member && 'displayName' in i.member ? i.member.displayName : null) || i.user.username },
      );
      await i.editReply({ embeds: [this.appliedCard(r)] }).catch(() => undefined);
    } catch (e) {
      const msg = this.errMsg(e);
      this.lastApply.set(i.user.id, raw);
      if (this.lastApply.size > 1000) this.lastApply.clear();
      await i.editReply({
        embeds: [this.failCard(msg)],
        components: [new ActionRowBuilder<ButtonBuilder>().addComponents(
          new ButtonBuilder().setCustomId(APPLY_RETRY).setLabel('다시 입력하기').setStyle(ButtonStyle.Primary).setEmoji('✏️'),
        )],
      }).catch(() => undefined);
    }
  }

  /** 새 신청을 운영진 채널에 — 승인/거절 버튼. 돌려준 값(채널ID:메시지ID)을 신청에 저장해 결과를 그 글에 단다 */
  async notifyApplication(a: {
    id: number; name: string; riotName: string; riotTag: string; soloTier: string | null; soloLp: number | null;
    mainLane: string | null; subLane: string | null; source: string; discordUserId: string | null; sameName: boolean;
    kind?: string; birthYear?: number | null; peakTier?: string | null; address?: string | null; mbti?: string | null;
  }): Promise<string | null> {
    const ch = await this.opsChannel();
    if (!ch) return null;
    const lanes = [a.mainLane, a.subLane].filter(Boolean).map((l) => LANE_KR[l!] ?? l).join(' / ');
    const extra = [a.birthYear ? `${a.birthYear}년생` : null, a.address, a.mbti].filter(Boolean).join(' · ');
    const embed = new EmbedBuilder()
      .setTitle(`📝 새 회원 등록 신청 — ${a.name}`)
      .setColor(a.sameName ? 0xef4444 : 0x22c55e)
      .setDescription(a.sameName ? '⚠️ **같은 이름의 회원이 이미 있어요.**\n같은 사람인지 확인해 주세요.' : null)
      .addFields(
        { name: '🎮 롤 아이디', value: `\`${a.riotName}#${a.riotTag}\``, inline: true },
        { name: '🏅 솔랭', value: a.soloTier ? `${a.soloTier}${a.soloLp != null ? ` ${a.soloLp}LP` : ''}` : '기록 없음', inline: true },
        { name: '🧭 라인', value: lanes || '선택 안 함', inline: true },
        ...(a.peakTier ? [{ name: '🏆 최고 티어', value: a.peakTier, inline: true }] : []),
        ...(extra ? [{ name: '🙋 기타', value: extra, inline: true }] : []),
        { name: '💬 신청 경로', value: a.discordUserId ? `디스코드 <@${a.discordUserId}>` : '사이트 링크', inline: true },
      )
      .setFooter({ text: `${a.kind === 'FULL' ? '정식' : '간편'} 신청 #${a.id} · 사이트 「가입 요청」에서도 처리할 수 있어요` });
    const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder().setCustomId(`app:approve:${a.id}`).setLabel('회원으로 등록').setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId(`app:reject:${a.id}`).setLabel('거절').setStyle(ButtonStyle.Danger),
    );
    try {
      const msg = await ch.send({ embeds: [embed], components: [row], allowedMentions: { parse: [] } });
      return `${msg.channelId}:${msg.id}`;
    } catch (e) {
      this.logger.warn(`회원 등록 신청 알림 실패: ${(e as Error).message}`);
      return null;
    }
  }

  /**
   * 승인된 사람에게 「모임원」 역할을 준다. 봇에 「역할 관리」 권한이 있고, 봇 역할이 모임원보다 위에 있어야 한다.
   * 돌려준 글은 운영진 채널 결과에 붙인다
   */
  private async grantMemberRole(discordUserId: string): Promise<string> {
    try {
      const ch = (await this.welcomeChannel()) ?? (await this.opsChannel());
      if (!ch || !('guild' in ch)) return '⚠️ 모임원 역할: 서버를 찾지 못했어요';
      const guild = ch.guild;
      const roleId = (await this.prisma.appSetting.findUnique({ where: { key: 'discord.memberRoleId' } }).catch(() => null))?.value || DEFAULT_MEMBER_ROLE;
      const role = guild.roles.cache.get(roleId) ?? guild.roles.cache.find((r) => r.name === '모임원');
      if (!role) return '⚠️ 모임원 역할을 찾지 못했어요';
      const m = await guild.members.fetch(discordUserId).catch(() => null);
      if (!m) return '⚠️ 모임원 역할: 이 사람이 서버에 없어요';
      if (m.roles.cache.has(role.id)) return `🏷️ 이미 ${role.name} 역할이 있어요`;
      const me = await guild.members.fetchMe();
      if (!me.permissions.has('ManageRoles') || me.roles.highest.position <= role.position) {
        return `⚠️ ${role.name} 역할을 주지 못했어요 — 봇에 「역할 관리」 권한을 주고, 서버 설정 → 역할에서 봇 역할을 ${role.name} 보다 위로 올려 주세요`;
      }
      await m.roles.add(role, '롤부기 회원 등록 승인');
      return `🏷️ ${role.name} 역할을 줬어요`;
    } catch (e) {
      this.logger.warn(`모임원 역할 부여 실패: ${(e as Error).message}`);
      return `⚠️ 모임원 역할을 주지 못했어요 — ${(e as Error).message}`;
    }
  }

  /** 처리 결과 — 신청 글의 버튼을 내리고 답글로. 디스코드로 신청한 사람에게는 DM · 모임원 역할, 승인은 환영 채널에 공개 환영 */
  async notifyApplicationResult(a: { opsMessage: string | null; discordUserId: string | null; name: string }, text: string, approved: boolean) {
    if (!this.client?.isReady()) return;
    if (approved && a.discordUserId) text += `\n${await this.grantMemberRole(a.discordUserId)}`;
    if (approved && (await this.flag(WELCOME_KEY))) {
      const wc = await this.welcomeChannel();
      await wc?.send({
        content: `🎉 ${a.discordUserId ? `<@${a.discordUserId}>` : `**${a.name}**`} 님이 롤부기 회원이 됐어요! 다 같이 환영해 주세요 🐢`,
        allowedMentions: { users: a.discordUserId ? [a.discordUserId] : [] },
      }).catch((e) => this.logger.warn(`공개 환영 실패: ${(e as Error).message}`));
    }
    let done = false;
    if (a.opsMessage) {
      const [channelId, messageId] = a.opsMessage.split(':');
      const ch = await this.client.channels.fetch(channelId).catch(() => null);
      const msg = ch && 'messages' in ch ? await ch.messages.fetch(messageId).catch(() => null) : null;
      if (msg) {
        await msg.edit({ components: [] }).catch(() => undefined);
        done = !!(await msg.reply({ content: text, allowedMentions: { parse: [] } }).catch(() => null));
      }
    }
    if (!done) await (await this.opsChannel())?.send({ content: text, allowedMentions: { parse: [] } }).catch(() => undefined);
    if (a.discordUserId) {
      await this.dm(a.discordUserId, new EmbedBuilder().setColor(approved ? 0x22c55e : 0x94a3b8)
        .setTitle(approved ? '🎉 롤부기 회원이 됐어요!' : '롤부기 회원 등록 결과를 알려 드려요')
        .setDescription(approved
          ? [`**${a.name}** 님, 환영해요! 🐢`, '', '이제 내전에 참여하면 전적이 자동으로 쌓여요.', '• `/전적` — 내 내전 기록 보기', '• `/랭킹` — 이번 달 순위 보기', '• `/회원등록 정식` — 출생연도·최고 티어 등 내 정보 채우기'].join('\n')
          : ['아쉽지만 이번 신청은 등록되지 않았어요.', '', '잘못 넣은 정보가 있었다면 다시 신청할 수 있어요.', '궁금한 점은 운영진에게 편하게 물어봐 주세요.'].join('\n'))
        .setFooter({ text: SITE }));
    }
  }

  /** 버튼: app:approve:ID / app:reject:ID — 디스코드 ID 를 등록한 운영진만 */
  private async handleApplicationButton(i: import('discord.js').ButtonInteraction) {
    const [, kind, raw] = i.customId.split(':');
    const id = Number(raw);
    await i.deferReply({ flags: MessageFlags.Ephemeral }); // 3초 안에 — DB 보기 전에 먼저 받는다
    if (!Number.isFinite(id) || !this.appHandler) return void i.editReply({ content: '처리할 수 없는 신청입니다' });
    const actor = await this.prisma.admin.findFirst({ where: { discordUserId: i.user.id, role: { in: ['ADMIN', 'SUPER'] } }, select: { id: true, name: true, username: true } });
    if (!actor) {
      return void i.editReply({ content: '운영진 계정에 디스코드 사용자 ID 가 등록돼 있어야 여기서 처리할 수 있어요. 사이트의 「가입 요청 → 회원 등록」에서 처리해 주세요.' });
    }
    try {
      if (kind === 'approve') await this.appHandler.approve(id, actor.id);
      else await this.appHandler.reject(id, actor.id, '디스코드에서 거절');
      await this.prisma.auditLog.create({
        data: {
          actorId: actor.id, actorName: actor.name || actor.username, actorRole: 'DISCORD', method: 'POST', path: `/discord/member-applications/${id}/${kind}`,
          resource: 'member-applications', action: kind === 'approve' ? 'APPROVE' : 'REJECT', summary: `회원 등록 신청 #${id} ${kind === 'approve' ? '승인' : '거절'} (디스코드)`, statusCode: 200,
        },
      }).catch(() => undefined);
      await i.editReply({ content: kind === 'approve' ? '✅ 회원으로 등록했어요' : '거절했어요' });
    } catch (e) {
      const res = (e as { response?: { message?: string } }).response;
      await i.editReply({ content: `처리하지 못했어요 — ${res?.message ?? (e as Error).message}` }).catch(() => undefined);
    }
  }
}
