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

const LANE_KR: Record<string, string> = { TOP: '탑', JUNGLE: '정글', MID: '미드', BOT: '원딜', SUPPORT: '서폿' };
const PERIOD: Record<string, string> = { month: '이번 달', prev: '지난달', '30d': '최근 30일', all: '전체' };
const BLUE = 0x3b82f6, RED = 0xef4444, GRAY = 0x6b7280;
const MIN_RANK_GAMES = 5;
const LINK_BUTTON = 'lolbugi-link', LINK_MODAL = 'lolbugi-link-modal';
const norm = (x: string) => x.replace(/\s+/g, '').toLowerCase(); // 승률·KDA 순위는 이만큼은 뛴 사람만 (2판 100% 가 1등이 되지 않게)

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
    name: '최근', description: '최근 내전 결과',
    options: [{ type: ApplicationCommandOptionType.Integer, name: '판수', description: '기본 3판 (최대 5판)', min_value: 1, max_value: 5 }],
  },
];

export type TeamPost = { title: string; blue: { name: string; lane?: string }[]; red: { name: string; lane?: string }[] };

@Injectable()
export class DiscordService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(DiscordService.name);
  private client: Client | null = null;

  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
    private readonly stats: ScrimStatsService,
  ) {}

  /** 알림을 보낼 수 있는지 — 화면이 「디스코드로 보내기」 버튼을 보일지 정한다 */
  get enabled() {
    return !!this.client?.isReady() && !!this.config.get<string>('DISCORD_CHANNEL_ID');
  }

  async onModuleInit() {
    const token = this.config.get<string>('DISCORD_BOT_TOKEN');
    if (!token) { this.logger.log('디스코드 봇 꺼짐 — DISCORD_BOT_TOKEN 이 없습니다'); return; }
    const client = new Client({ intents: [GatewayIntentBits.Guilds] });
    client.once(Events.ClientReady, async (c) => {
      this.logger.log(`디스코드 봇 켜짐 — ${c.user.tag}`);
      try {
        const guild = this.config.get<string>('DISCORD_GUILD_ID');
        // 서버를 정하면 명령어가 바로 보인다 (전체 등록은 반영에 시간이 걸림)
        if (guild) await c.application.commands.set(COMMANDS, guild);
        else await c.application.commands.set(COMMANDS);
      } catch (e) {
        this.logger.warn(`명령어 등록 실패: ${(e as Error).message}`);
      }
    });
    client.on(Events.InteractionCreate, (i) => {
      if (i.isAutocomplete()) void this.autocomplete(i).catch(() => undefined);
      else if (i.isChatInputCommand() && i.commandName === '계정연결') void i.showModal(this.linkModal()).catch(() => undefined);
      else if (i.isChatInputCommand()) void this.command(i);
      else if (i.isButton() && i.customId === LINK_BUTTON) void i.showModal(this.linkModal()).catch(() => undefined);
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
    const id = this.config.get<string>('DISCORD_CHANNEL_ID');
    if (!this.client?.isReady() || !id) return null;
    const ch = await this.client.channels.fetch(id).catch(() => null);
    return ch?.isSendable() ? ch : null;
  }

  /** 팀 짜기·팀장 뽑기에서 확정한 팀 */
  async postTeams(t: TeamPost): Promise<boolean> {
    const ch = await this.channel();
    if (!ch) return false;
    const line = (p: { name: string; lane?: string }) => (p.lane && LANE_KR[p.lane] ? `\`${LANE_KR[p.lane]}\` ${p.name}` : p.name);
    const embed = new EmbedBuilder()
      .setTitle(`⚔️ ${t.title}`)
      .setColor(GRAY)
      .addFields(
        { name: '🔵 블루', value: t.blue.map(line).join('\n') || '-', inline: true },
        { name: '🔴 레드', value: t.red.map(line).join('\n') || '-', inline: true },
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
    const champs = await this.champNames();

    // 판마다 한 줄: 이긴 팀 · MVP
    const rows = list.slice(-10).map((m, i) => {
      const win = m.players.filter((p) => p.win);
      const mvp = m.players.find((p) => p.mvp);
      const min = Math.round(m.durationSec / 60);
      return `**${i + 1}판** ${m.blueWin ? '🔵 블루 승' : '🔴 레드 승'} · ${min}분\n` +
        `　이긴 팀: ${win.map((p) => nameOf(p.puuid)).join(', ')}` +
        (mvp ? `\n　MVP: ${nameOf(mvp.puuid)}${champs[mvp.championId] ? ` (${champs[mvp.championId]})` : ''} ${mvp.kills}/${mvp.deaths}/${mvp.assists}` : '');
    });
    // 이번 묶음에서 가장 많이 이긴 사람
    const wins = new Map<string, { w: number; g: number }>();
    for (const m of list) for (const p of m.players) {
      const k = nameOf(p.puuid);
      const v = wins.get(k) ?? { w: 0, g: 0 };
      v.g++; if (p.win) v.w++;
      wins.set(k, v);
    }
    const top = [...wins.entries()].filter(([, v]) => v.w > 0).sort((a, b) => b[1].w - a[1].w || a[1].g - b[1].g).slice(0, 3);
    const embed = new EmbedBuilder()
      .setTitle(`📊 내전 결과 ${list.length}판`)
      .setColor(GRAY)
      .setDescription(rows.join('\n\n') + (list.length > 10 ? `\n\n…앞의 ${list.length - 10}판 생략` : ''))
      .setTimestamp(new Date());
    if (top.length) embed.addFields({ name: '🏆 많이 이긴 사람', value: top.map(([n, v]) => `${n} ${v.w}승 ${v.g - v.w}패`).join(' · ') });
    await ch.send({ embeds: [embed], ...(await this.linkPrompt(list.flatMap((m) => m.players.map((p) => p.puuid)), embed)) });
  }

  // ───────── 명령어 ─────────

  private async command(i: ChatInputCommandInteraction) {
    try {
      await i.deferReply(); // 통계 계산이 3초를 넘을 수 있다 — 먼저 「생각 중」으로 받아 둔다
      if (i.commandName === '전적') await i.editReply({ embeds: [await this.record(i.options.getString('이름', true), i.options.getString('기간') ?? 'all')] });
      else if (i.commandName === '랭킹') await i.editReply({ embeds: [await this.ranking(i.options.getString('기준') ?? '승률', i.options.getString('기간') ?? 'month')] });
      else if (i.commandName === '최근') {
        const { embed, puuids } = await this.recent(i.options.getInteger('판수') ?? 3);
        await i.editReply({ embeds: [embed], ...(await this.linkPrompt(puuids, embed)) });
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
    if (!p) return new EmbedBuilder().setColor(GRAY).setDescription(`**${name}** — ${PERIOD[period] ?? ''} 내전 기록이 없어요.\n내 롤 계정이 회원에 연결 안 됐다면 \`/계정연결\` 로 연결해 주세요.`);
    const champs = await this.champNames();
    const lanes = Object.entries(p.positions as Record<string, { games: number; wins: number; winRate: number }>)
      .sort((a, b) => b[1].games - a[1].games)
      .map(([pos, v]) => `${LANE_KR[pos] ?? pos} ${v.games}판 ${v.winRate}%`).join(' · ');
    const top = (p.champions as { championId: number; games: number; wins: number }[]).slice(0, 3)
      .map((c) => `${champs[c.championId] ?? c.championId} ${c.games}판 ${c.wins}승`).join(' · ');
    const form = p.recentForm.split('').map((x: string) => (x === 'W' ? '🟦' : '🟥')).join('');
    return new EmbedBuilder()
      .setTitle(`${p.name} · ${PERIOD[period]}`)
      .setColor(p.winRate >= 50 ? BLUE : RED)
      .addFields(
        { name: '전적', value: `${p.games}판 ${p.wins}승 ${p.games - p.wins}패 (${p.winRate}%)`, inline: true },
        { name: 'KDA', value: `${p.kda} (${(p.kills / p.games).toFixed(1)}/${(p.deaths / p.games).toFixed(1)}/${(p.assists / p.games).toFixed(1)})`, inline: true },
        { name: 'MVP', value: `${p.mvp}회`, inline: true },
        ...(p.soloTier ? [{ name: '솔랭', value: p.soloTier, inline: true }] : []),
        { name: '최근 10판', value: form || '-' },
        { name: '라인', value: lanes || '-' },
        ...(top ? [{ name: '많이 한 챔피언', value: top }] : []),
      );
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
    return new EmbedBuilder()
      .setTitle(`🏆 ${PERIOD[period]} ${by} 순위`)
      .setColor(GRAY)
      .setDescription(top.length
        ? top.map((p, n) => `${medal[n] ?? `\`${n + 1}\``} **${p.name}** ${val(p)} · ${p.games}판 ${p.wins}승`).join('\n')
        : '아직 기록이 없어요.')
      .setFooter(by === '승률' || by === 'KDA' ? { text: `${MIN_RANK_GAMES}판 이상 뛴 회원만` } : null);
  }

  private async recent(n: number) {
    const { rows } = await this.stats.matchList({ page: 1, size: n });
    const ids = rows.map((m) => m.id);
    const puuids = (await this.prisma.scrimPlayer.findMany({ where: { matchId: { in: ids } }, select: { puuid: true } })).map((p) => p.puuid);
    const champs = await this.champNames();
    const kst = (d: Date) => new Date(new Date(d).getTime() + 9 * 3600_000).toISOString().slice(5, 16).replace('T', ' ');
    const embed = new EmbedBuilder().setTitle(`🕹️ 최근 내전 ${rows.length}판`).setColor(GRAY);
    for (const m of rows) {
      const side = (s: string) => m.players.filter((p) => p.side === s)
        .map((p) => `${p.mvp ? '⭐' : ''}${p.name}${champs[p.championId] ? ` ${champs[p.championId]}` : ''} ${p.kills}/${p.deaths}/${p.assists}`).join('\n');
      embed.addFields(
        { name: `${kst(m.playedAt)} · ${Math.round(m.durationSec / 60)}분`, value: m.blueWin ? '🔵 블루 승' : '🔴 레드 승' },
        { name: '🔵 블루', value: side('BLUE') || '-', inline: true },
        { name: '🔴 레드', value: side('RED') || '-', inline: true },
      );
    }
    if (!rows.length) embed.setDescription('아직 기록이 없어요.');
    return { embed, puuids };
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

  private async champNames(): Promise<Record<number, string>> {
    try {
      const { champions } = (await this.stats.champions()) as { champions: Record<string, { name: string }> };
      return Object.fromEntries(Object.entries(champions).map(([k, v]) => [Number(k), v.name]));
    } catch {
      return {}; // 챔피언 이름을 못 받아도 나머지는 보여 준다
    }
  }
}
