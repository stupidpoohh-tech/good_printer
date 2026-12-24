import type { CustomerDef, FormId, JobKind, Order, Paper } from '../types';
import { getForm } from './forms';
import { pick } from '../utils/rng';

export const CUSTOMERS: CustomerDef[] = [
  { id: 'rookie', name: '김신입', role: '신입사원' },
  { id: 'manager', name: '박팀장', role: '영업팀장' },
  { id: 'hr', name: '이인사', role: '인사팀' },
  { id: 'finance', name: '최회계', role: '재무팀' },
  { id: 'intern', name: '정인턴', role: '인턴' },
  { id: 'visitor', name: '한과장', role: '기획팀' },
  { id: 'sales', name: '남대리', role: '해외영업팀' },
  { id: 'books', name: '문차장', role: '자료실' },
  { id: 'care', name: '이주임', role: '고객지원팀' },
  { id: 'design', name: '최과장', role: '디자인팀' },
  { id: 'facility', name: '장기사', role: '시설관리팀' },
];

export const MAX_COPIES = 30;
/** 손님이 한마디 하는 시간(초). 이 동안은 인내심이 줄지 않음 */
export const GREET_SECONDS = 2.2;

const FORM_WEIGHTS: [FormId, number][] = [
  ['draft', 3],
  ['expense', 4],
  ['proposal', 2.5],
  ['official', 3],
  ['label', 1.5],
];

function weightedForm(rng: () => number): FormId {
  const total = FORM_WEIGHTS.reduce((s, [, w]) => s + w, 0);
  let r = rng() * total;
  for (const [id, w] of FORM_WEIGHTS) {
    r -= w;
    if (r <= 0) return id;
  }
  return 'draft';
}

/** DAY 1~2 는 인쇄만, DAY 3 부터 복사·스캔 */
function pickKind(rng: () => number, day: number): JobKind {
  const r = rng();
  if (day < 3) return 'print';
  const copy = Math.min(0.26, 0.16 + day * 0.02);
  const scan = Math.min(0.16, 0.08 + day * 0.015);
  return r < copy ? 'copy' : r < copy + scan ? 'scan' : 'print';
}

export const KIND_LABEL: Record<JobKind, string> = { print: '인쇄', copy: '복사', scan: '스캔' };

export function buildTags(o: Pick<Order, 'kind' | 'formId' | 'copies' | 'duplex' | 'color' | 'paper' | 'staple'>): string[] {
  if (o.kind === 'scan') {
    const tags = ['스캔'];
    if (o.duplex === 'duplex') tags.push('양면');
    tags.push(o.color === 'color' ? '컬러' : '흑백');
    return tags;
  }
  const tags = [o.kind === 'copy' ? '복사' : getForm(o.formId).name, `${o.copies}부`];
  if (o.duplex === 'duplex') tags.push('양면');
  if (o.color === 'color') tags.push('컬러');
  if (o.paper === 'A3') tags.push('A3');
  if (o.staple) tags.push('스테이플');
  return tags;
}

// ── 대사 ───────────────────────────────────────────────────────
const SMALL_TALK = [
  '안녕하세요! 오늘 너무 춥지 않아요?',
  '빨리 퇴근하고 싶어요…',
  '어제 야근했더니 눈이 감겨요.',
  '커피 한 잔 하고 왔어요~',
  '팀장님이 찾으시기 전에 얼른요.',
  '점심 뭐 드셨어요? 저는 아직이에요.',
  '여기 오면 종이 냄새가 좋아요.',
];
const FORM_TALK: Partial<Record<FormId, string[]>> = {
  draft: ['이번에는 한번에 통과해야 할 텐데요…', '결재 세 번째 올리는 거예요. 하하…'],
  expense: ['이번 달 법카 정산이 밀렸어요…', '영수증 붙이다가 손 베일 뻔했어요.'],
  proposal: ['오늘 오후에 PT 있어요. 떨려요…', '오후에 보고가 있어요.'],
  official: ['대외 발송 건이에요. 중요해요!', '협력사에 오늘 꼭 보내야 해요.'],
  label: ['택배 보낼 게 산더미예요…', '행사 명찰 붙이는 날이에요!'],
};
const KIND_TALK: Record<'copy' | 'scan', string[]> = {
  copy: ['원본은 이거 하나뿐이에요. 조심히요!', '회의 자료인데 인원이 늘었어요.'],
  scan: ['이거 파일로 좀 만들어 주세요.', '종이로 내면 안 받아 준대요…'],
};

function buildChat(rng: () => number, kind: JobKind, formId: FormId): string {
  const special = kind === 'print' ? FORM_TALK[formId] : KIND_TALK[kind];
  return special && rng() < 0.6 ? pick(rng, special) : pick(rng, SMALL_TALK);
}

export function buildSpeech(o: Pick<Order, 'kind' | 'formId' | 'copies' | 'duplex' | 'color' | 'paper' | 'staple' | 'urgent' | 'revised' | 'scanFirst' | 'scanned'>): string {
  const head = o.revised ? '아, 한 부 더요! ' : o.urgent ? '급해요! ' : '';
  if (o.kind === 'scan') {
    return `${head}이 ${getForm(o.formId).name} ${o.color === 'color' ? '컬러로' : '흑백으로'} 스캔 부탁해요.${o.duplex === 'duplex' ? ' 앞뒤 다요.' : ''}`;
  }
  const what = o.kind === 'copy' ? `이 원본 ${o.copies}부 복사` : `${getForm(o.formId).name} ${o.copies}부 출력`;
  const extras = [o.paper === 'A3' ? 'A3' : '', o.color === 'color' ? '컬러' : '', o.duplex === 'duplex' ? '양면' : ''].filter(Boolean);
  // 받침 있는 '양면'만 '으로', 나머지(A3·컬러·라벨 용지)는 '로'
  const how = extras.length ? ` ${extras.join(' ')}${extras[extras.length - 1] === '양면' ? '으로' : '로'}요.` : '';
  const tail = o.staple ? ' 스테이플러도 콕!' : '';
  const first=o.scanFirst && !o.scanned ? '원본을 스캔하고 ' : '';
  return `${head}${first}${what} 부탁해요.${how}${tail}`;
}

export function patienceFor(day: number): number {
  return Math.max(36, 60 - (day - 1) * 3);
}

/**
 * 일자·난수 기반 주문 생성 (같은 시드 → 같은 주문 순서 → 일일 랭킹 공정성)
 * DAY 1: 흑백·단면·A4 인쇄만 / DAY 2: 컬러·양면·A3·부수 조합 / DAY 3: 스테이플·복사·스캔 / DAY 4~: 전부
 */
export function generateOrder(rng: () => number, day: number, id: number): Order {
  // One identity per animal. Keep the original RNG draw for reproducible orders.
  const customer = pick(rng, CUSTOMERS);
  const drawn = pickKind(rng, day);
  const scanFirst = day>=4 && id%6===3;
  const kind = scanFirst ? (id%12===3?'print':'copy') : drawn;
  let formId = weightedForm(rng);
  if (kind !== 'print' && formId === 'label') formId = 'official';
  if (day === 1 && formId === 'label') formId = 'draft';
  // 제안서는 회의·보고용이라 대량으로 뽑는 경향 (초반에는 조금 덜)
  const bulk = kind === 'print' && formId === 'proposal';
  const roll = rng();
  const copies =
    kind === 'scan'
      ? 1
      : bulk
        ? day === 1
          ? 4 + Math.floor(roll * 3)
          : day === 2
            ? 6 + Math.floor(roll * 5)
            : Math.min(MAX_COPIES, 10 + Math.floor(roll * (6 + day * 2)))
        : 1 + Math.floor(roll * (day === 1 ? 3 : Math.min(9, 3 + day)));
  const rDuplex = rng();
  const rColor = rng();
  const rPaper = rng();
  const rStaple = rng();
  const duplex = day >= 2 && rDuplex < Math.min(0.55, 0.25 + day * 0.05) ? 'duplex' : 'simplex';
  const color = day >= 2 && rColor < Math.min(0.5, 0.2 + day * 0.05) ? 'color' : 'mono';
  let paper: Paper = 'A4';
  if (kind === 'scan') paper = 'A4';
  else if (formId === 'label') paper = 'A4';
  else if (day >= 2 && rPaper < Math.min(0.3, 0.08 + day * 0.04)) paper = 'A3';
  const staple =
    day >= 3 && kind !== 'scan' && formId !== 'label' && (copies >= 2 || duplex === 'duplex') && rStaple < Math.min(0.75, 0.4 + day * 0.07);
  const patienceMax = patienceFor(day)+(scanFirst?12:0);
  const base = { kind, formId, color, duplex, paper, copies, staple } as const;
  return {
    id,
    tint: CUSTOMERS.indexOf(customer),
    scanFirst,
    customer,
    ...base,
    patience: patienceMax,
    patienceMax,
    chat: buildChat(rng, scanFirst?'scan':kind, formId),
    greet: id === 1 || id % 7 === 0 ? GREET_SECONDS : 0,
    speech: buildSpeech({...base,scanFirst}),
    tags: buildTags(base),
    original: kind === 'print' && !scanFirst ? undefined : 'customer',
  };
}
