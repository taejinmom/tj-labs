// 라벨 → DB 필드명 매핑 (소모임 앱 템플릿 다양한 표기 지원)
const KEY_MAP: Record<string, string> = {
  // name
  '이름': 'name',
  '성함': 'name',
  // birthYear (년생 또는 "생년월일" 95.11.20 형태)
  '년생': 'birthYear',
  '생년': 'birthYear',
  '생년월일': 'birthYear',
  '생일': 'birthYear',
  '나이': 'birthYear',
  // lolId
  '아이디': 'lolId',
  '소환사명': 'lolId',
  '소환사': 'lolId',
  '닉네임': 'lolId',
  // lane
  '주라인': 'mainLane',
  '메인': 'mainLane',
  '메인라인': 'mainLane',
  '메인포지션': 'mainLane',
  '포지션': 'mainLane',
  '부라인': 'subLane',
  '서브': 'subLane',
  '서브라인': 'subLane',
  // tier
  '탑티어': 'peakTier',
  '최고티어': 'peakTier',
  '피크티어': 'peakTier',
  '현티어': 'currentTier',
  '현재티어': 'currentTier',
  '지금티어': 'currentTier',
  // extra
  '거주지': 'address',
  '지역': 'address',
  '사는곳': 'address',
  'mbti': 'mbti',
  'MBTI': 'mbti',
  '한마디': 'intro',
  '자기소개': 'intro',
  '소개': 'intro',
};

const LANE_MAP: Record<string, string> = {
  '탑': 'TOP', 'top': 'TOP', '탑라인': 'TOP',
  '정글': 'JUNGLE', '정': 'JUNGLE', 'jg': 'JUNGLE', 'jungle': 'JUNGLE', '정글러': 'JUNGLE',
  '미드': 'MID', 'mid': 'MID', '미드라인': 'MID',
  '원딜': 'BOT', '바텀': 'BOT', '바텀라인': 'BOT', 'bot': 'BOT', 'adc': 'BOT', 'ad': 'BOT',
  '서폿': 'SUPPORT', '서포터': 'SUPPORT', 'supp': 'SUPPORT', 'sup': 'SUPPORT', 'support': 'SUPPORT',
};

function normalizeKey(raw: string): string {
  return raw
    .trim()
    .replace(/^\d+[.)]\s*/, '')
    .replace(/^[-*·•]\s*/, '')
    .replace(/\s+/g, '')
    .toLowerCase();
}

function normalizeLane(val: string): string | null {
  const key = val.trim().toLowerCase();
  return LANE_MAP[key] ?? null;
}

// "95", "1995", "95.11.20", "1995.11.20", "95년생" 등에서 년생 2자리 추출
function normalizeBirthYear(val: string): number | null {
  const m = val.match(/\d+/);
  if (!m) return null;
  const n = parseInt(m[0], 10);
  if (isNaN(n)) return null;
  if (n > 1900 && n < 2100) return n % 100;
  if (n >= 0 && n <= 99) return n;
  return null;
}

export type ParsedResult = {
  parsed: Record<string, string | number>;
  unmatched: Array<{ key: string; value: string }>;
};

export function parseTemplate(text: string): ParsedResult {
  const parsed: Record<string, string | number> = {};
  const unmatched: Array<{ key: string; value: string }> = [];
  const lines = text.split(/\r?\n/);

  for (const rawLine of lines) {
    const segments = rawLine.split(/[/|]/);
    for (const seg of segments) {
      const match = seg.match(/^\s*(.+?)\s*[:：=]\s*(.+?)\s*$/);
      if (!match) continue;
      const keyRaw = match[1];
      const value = match[2].trim();
      if (!value) continue;

      const key = normalizeKey(keyRaw);
      const field = KEY_MAP[key];

      if (!field) {
        unmatched.push({ key: keyRaw.trim(), value });
        continue;
      }

      if (field === 'birthYear') {
        const yr = normalizeBirthYear(value);
        if (yr !== null) parsed[field] = yr;
      } else if (field === 'mainLane' || field === 'subLane') {
        const lane = normalizeLane(value);
        parsed[field] = lane ?? value; // 매칭 안 되면 raw 그대로 (사용자가 폼에서 선택)
      } else {
        parsed[field] = value;
      }
    }
  }

  return { parsed, unmatched };
}
