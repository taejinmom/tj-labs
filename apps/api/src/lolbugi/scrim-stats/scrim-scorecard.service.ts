import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import { DEFAULT_PARAMS, ModelParams } from './lane-skill';
import { MODEL_KEY, ModelState, ScrimStatsService } from './scrim-stats.service';

// 이만큼 기록이 쌓인 뒤의 판부터 시험한다 (초반은 다들 기록이 없어 시험이 안 됨)
const WARMUP = 50;
// 새 판이 이만큼 쌓일 때마다 비중을 다시 시험한다
const TUNE_EVERY = 30;
// 뒤쪽 30% 검증에서 이만큼(로그 오차)은 나아져야 바꾼다 — 우연히 좋아 보인 값에 흔들리지 않게
const MIN_GAIN = 0.005;
const VALID_RATIO = 0.3;

const CANDIDATES: ModelParams[] = [];
for (const steps of [4, 6, 8, 10, 12, 16])
  for (const maxBonus of [4, 6])
    for (const ownShrink of [3, 6, 10])
      for (const scale of [200, 250, 300, 400, 500]) CANDIDATES.push({ steps, maxBonus, ownShrink, scale });

type Try = { p: number; win: boolean };
const logloss = (xs: Try[]) => xs.reduce((s, x) => s - Math.log(Math.min(0.999, Math.max(0.001, x.win ? x.p : 1 - x.p))), 0) / Math.max(xs.length, 1);
const hitRate = (xs: Try[]) => xs.filter((x) => (x.p > 0.5) === x.win).length / Math.max(xs.length, 1);
const round = (v: number, n = 3) => Math.round(v * 10 ** n) / 10 ** n;

/**
 * 예측 성적표 — 판마다 '그 판 직전까지의 기록'만으로 예상 승률을 계산해 저장하고 실제 결과와 비교한다.
 * 지금 계산식이 쓰이기 시작한 뒤의 판만 진짜 성적이다 (그 전 판은 계산식을 만들 때 참고했으므로 '과거 시험').
 */
@Injectable()
export class ScrimScorecardService {
  private readonly logger = new Logger(ScrimScorecardService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly stats: ScrimStatsService,
  ) {}

  /** 수집 뒤에 부른다: 새 판 채점 → 충분히 쌓였으면 비중 재조정 */
  async afterSync(): Promise<string | null> {
    await this.ensureModel();
    const filled = await this.fill();
    const tuned = await this.tune();
    return [filled && `예측 채점 ${filled}판`, tuned?.applied && '예측 비중 조정'].filter(Boolean).join(' · ') || null;
  }

  /** 처음이면 지금 계산식을 1번으로 등록한다 — 이 시각 이후의 판부터 진짜 성적 */
  private async ensureModel() {
    if (await this.prisma.appSetting.findUnique({ where: { key: MODEL_KEY } })) return;
    await this.saveModel({ version: 1, since: new Date().toISOString(), params: DEFAULT_PARAMS, log: [], lastTunedLive: 0 });
  }

  private async saveModel(m: ModelState) {
    const value = JSON.stringify(m);
    await this.prisma.appSetting.upsert({ where: { key: MODEL_KEY }, create: { key: MODEL_KEY, value }, update: { value } });
  }

  /** 예상 승률이 아직 없는 판을 채운다 */
  private async fill(): Promise<number> {
    const { params, version, since } = await this.stats.model();
    const data = await this.stats.load();
    let n = 0;
    for (const [i, m] of data.matches.entries()) {
      if (i < WARMUP || m.predBlue != null) continue;
      const [p] = await this.stats.predictPast(data, i, [params]);
      await this.prisma.scrimMatch.update({
        where: { id: m.id },
        data: { predBlue: p, predModel: m.playedAt >= new Date(since) ? version : 0 }, // 0 = 과거 시험
      });
      n++;
    }
    return n;
  }

  /** 비중 후보들을 전체 기록에 시험해, 앞 70%에서 고른 값이 뒤 30%에서도 나을 때만 바꾼다 */
  async tune(force = false) {
    const model = await this.stats.model();
    const live = await this.prisma.scrimMatch.count({ where: { predModel: { gt: 0 } } });
    if (!force && live - model.lastTunedLive < TUNE_EVERY) return null;

    const data = await this.stats.load();
    const list = [model.params, ...CANDIDATES];
    const tries: Try[][] = list.map(() => []);
    for (let i = WARMUP; i < data.matches.length; i++) {
      const ps = await this.stats.predictPast(data, i, list);
      ps.forEach((p, k) => tries[k].push({ p, win: data.matches[i].blueWin }));
    }
    const n = tries[0].length;
    if (n < TUNE_EVERY) return null;
    const cut = Math.floor(n * (1 - VALID_RATIO));
    let best = 0;
    for (let k = 1; k < list.length; k++) if (logloss(tries[k].slice(0, cut)) < logloss(tries[best].slice(0, cut))) best = k;
    const measure = (k: number) => ({
      params: list[k],
      select: round(logloss(tries[k].slice(0, cut))),
      valid: round(logloss(tries[k].slice(cut))),
      validHit: round(hitRate(tries[k].slice(cut))),
    });
    const now = measure(0), next = measure(best);
    const applied = best > 0 && now.valid - next.valid >= MIN_GAIN && next.validHit >= now.validHit;
    const at = new Date().toISOString();
    await this.saveModel({
      ...(applied ? { version: model.version + 1, since: at, params: list[best] } : { version: model.version, since: model.since, params: model.params }),
      lastTunedLive: live,
      log: [{ at, games: n, applied, now, next }, ...model.log].slice(0, 20),
    });
    this.logger.log(`예측 비중 시험 ${n}판: ${applied ? '변경' : '유지'} (검증 ${now.valid} → ${next.valid})`);
    return { applied, games: n, now, next };
  }

  /** 화면용 */
  async scorecard() {
    const model = await this.stats.model();
    const data = await this.stats.load();
    const rows = data.matches
      .filter((m) => m.predBlue != null)
      .map((m) => {
        const p = m.predBlue!;
        return {
          id: m.id, playedAt: m.playedAt, name: m.name, probBlue: round(p), blueWin: m.blueWin,
          live: (m.predModel ?? 0) > 0, hit: (p > 0.5) === m.blueWin,
          blue: names(m, 'BLUE'), red: names(m, 'RED'),
        };
      })
      .reverse();
    function names(m: (typeof data.matches)[number], side: string) {
      return m.players.filter((p) => p.side === side).map((p) => data.players.get(data.keyOf(p.puuid))?.name ?? '?');
    }
    const sum = (xs: typeof rows) => {
      const bands = [[50, 55], [55, 60], [60, 65], [65, 101]].map(([lo, hi]) => {
        const g = xs.filter((x) => { const f = Math.max(x.probBlue, 1 - x.probBlue) * 100; return f >= lo && f < hi; });
        return {
          label: hi > 100 ? `${lo}% 이상` : `${lo}~${hi}%`, games: g.length, hits: g.filter((x) => x.hit).length,
          expected: g.length ? round((g.reduce((s, x) => s + Math.max(x.probBlue, 1 - x.probBlue), 0) / g.length) * 100, 1) : null,
        };
      });
      return { games: xs.length, hits: xs.filter((x) => x.hit).length, bands };
    };
    const live = sum(rows.filter((r) => r.live));
    return {
      live, past: sum(rows.filter((r) => !r.live)), rows,
      since: model.since, version: model.version,
      nextTuneIn: Math.max(0, TUNE_EVERY - (live.games - model.lastTunedLive)),
      log: model.log.map(({ at, games, applied }) => ({ at, games, applied })),
    };
  }
}
