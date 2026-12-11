/**
 * 라인별 실력 — 라인전 승패 · CS 차 · 라인전 AI 점수를 상대 실력에 맞춰 보정해 합친다.
 * 판을 시간 순서대로 add() 하면, 그때까지의 기록으로 bonus() 가 '전체 실력 대비 몇 단계'인지 돌려준다.
 */
type LaneRow = { key: string; position: string; laneCs: number; laneAiScore: number };
type Sum = { games: number; form: number };

/** 예측 비중 — 성적표(scrim-scorecard)가 새 판 결과를 보고 다시 맞춘다 */
export type ModelParams = {
  steps: number;     // 평균 라인전 성적 1.0(매번 압승)을 몇 단계로 볼지
  maxBonus: number;  // 라인 기록만으로 움직일 수 있는 최대 단계
  ownShrink: number; // 그 라인 판수가 이만큼이면 그 라인 기록과 다른 라인 기록을 반반 믿는다
  scale: number;     // 예상 승률 기울기. 레이팅 변동(200)보다 완만하게 — 200 은 유리한 쪽을 지나치게 확신했다
};
export const DEFAULT_PARAMS: ModelParams = { steps: 8, maxBonus: 4, ownShrink: 6, scale: 300 };
/** 운영진이 고정한 내부티어가 기본 실력에서 차지하는 비중 (나머지는 내전 레이팅·솔랭) */
export const LOCKED_TIER_WEIGHT = 0.7;

const OTHER_SHRINK = 8; // 다른 라인 기록을 평균(0) 쪽으로 당기는 정도
// 그 라인 기록이 하나도 없을 때만 빼는 단계
const NO_RECORD = { main: 0, sub: 0.5, off: 1 } as const;
// 정글·서폿은 CS 가 실력과 관계가 적어 비중을 낮춘다
const CS_WEIGHT: Record<string, number> = { JUNGLE: 0.3, SUPPORT: 0.1 };

const clamp = (v: number, max: number) => Math.max(-max, Math.min(max, v));

export class LaneSkill {
  private readonly lanes = new Map<string, Map<string, Sum>>();

  /** x·y 맞라인 한 판. outcome = x 의 라인전 결과(1·0.5·0), expected = 그 판 당시 실력으로 본 x 의 기대값 */
  add(x: LaneRow, y: LaneRow, outcome: number, expected: number) {
    const edge = 2 * expected - 1;
    const wCs = CS_WEIGHT[x.position] ?? 1;
    const win = 2 * outcome - 1 - edge;
    const cs = clamp((x.laneCs - y.laneCs) / 15, 1) - edge;
    const ai = clamp((x.laneAiScore - y.laneAiScore) / 30, 1) - edge;
    const form = (win + wCs * cs + ai) / (2 + wCs);
    this.push(x.key, x.position, form);
    this.push(y.key, y.position, -form);
  }

  /** 그 라인에 섰을 때 전체 실력에서 더하거나 뺄 단계 */
  bonus(key: string | undefined, pos: string, fit: 'main' | 'sub' | 'off', q: ModelParams = DEFAULT_PARAMS) {
    const mine = key ? this.lanes.get(key) : undefined;
    const own = mine?.get(pos) ?? { games: 0, form: 0 };
    let games = 0, form = 0;
    for (const [p, v] of mine ?? []) if (p !== pos) { games += v.games; form += v.form; }
    const other = form / (games + OTHER_SHRINK);
    const avg = (own.form + q.ownShrink * other) / (own.games + q.ownShrink);
    return clamp(q.steps * avg, q.maxBonus) - (own.games ? 0 : NO_RECORD[fit]);
  }

  private push(key: string, pos: string, form: number) {
    let m = this.lanes.get(key);
    if (!m) this.lanes.set(key, (m = new Map()));
    const v = m.get(pos) ?? { games: 0, form: 0 };
    v.games++; v.form += form;
    m.set(pos, v);
  }
}
