import type { ErrorTag, Order, PrintSettings, SettlementResult, StapleJudge, StapleOutcome, Toner } from '../types';
import { getForm } from '../data/forms';

export const PAPER_MULT = { A4: 1, A3: 1.6, special: 2.2 } as const;
export const UNIT_PRICE = { mono: 150, color: 400 } as const;
export const STAPLE_FEE = 300;
export const ERROR_TAG_COST = 200;
export const PAPER_WASTE_PER_PAGE = 30;
export const STAPLE_EXTRA_MISS_COST = 300;
export const STAPLE_MAX_MISSES = 3;
export const TONER_REFILL_COST = 2000;

const round10 = (n: number) => Math.round(n / 10) * 10;

export function pagesOf(s: Pick<PrintSettings, 'copies' | 'duplex'>): number {
  return s.copies * (s.duplex === 'duplex' ? 2 : 1);
}

export function orderPrice(o: Pick<Order, 'formId' | 'copies' | 'duplex' | 'color' | 'paper' | 'staple'>): number {
  const base = getForm(o.formId).basePrice;
  const per = UNIT_PRICE[o.color] * PAPER_MULT[o.paper];
  return round10(base + per * pagesOf(o) + (o.staple ? STAPLE_FEE : 0));
}

export function dayTarget(day: number): number {
  return 22000 + (day - 1) * 6000;
}

// ── 스테이플 게이지 ─────────────────────────────────────────────
export const PERFECT_HALF = 0.05;
export const GOOD_HALF = 0.17;

/** 초당 왕복 횟수(커서 속도). 날이 갈수록 빨라짐 */
export function gaugeSpeed(day: number): number {
  return Math.min(1.8, 0.9 + (day - 1) * 0.12);
}

/** t초 경과 시 커서 위치 (0~1 삼각파) */
export function gaugePosition(t: number, speed: number): number {
  const p = (t * speed) % 2;
  return p <= 1 ? p : 2 - p;
}

export function judgeStaple(pos: number): StapleJudge {
  const d = Math.abs(pos - 0.5);
  if (d <= PERFECT_HALF) return 'PERFECT';
  if (d <= GOOD_HALF) return 'GOOD';
  return 'MISS';
}

// ── 토너 ───────────────────────────────────────────────────────
export function tonerUsage(job: Pick<PrintSettings, 'copies' | 'duplex' | 'color' | 'paper'>): Toner {
  const pages = pagesOf(job);
  const mult = job.paper === 'A3' ? 2 : job.paper === 'special' ? 1.2 : 1;
  if (job.color === 'mono') return { c: 0, m: 0, y: 0, k: 0.7 * pages * mult };
  const cmy = 0.9 * pages * mult;
  return { c: cmy, m: cmy, y: cmy, k: 0.3 * pages * mult };
}

export function lackingToner(toner: Toner, usage: Toner): (keyof Toner)[] {
  return (Object.keys(usage) as (keyof Toner)[]).filter((ch) => usage[ch] > 0 && toner[ch] < usage[ch]);
}

// ── 정산 ───────────────────────────────────────────────────────
export function findErrors(order: Order, job: PrintSettings): ErrorTag[] {
  const tags: ErrorTag[] = [];
  if (job.formId !== order.formId) tags.push('양식 불일치');
  if (order.duplex === 'duplex' && job.duplex === 'simplex') tags.push('양면 누락');
  if (order.duplex === 'simplex' && job.duplex === 'duplex') tags.push('불필요 양면');
  if (order.color !== job.color) tags.push('컬러 불일치');
  if (order.paper !== job.paper) tags.push('용지 불일치');
  if (order.copies !== job.copies) tags.push('부수 오차');
  return tags;
}

export function evaluateOrder(
  order: Order,
  job: PrintSettings,
  staple: StapleOutcome | null,
  patienceRatio: number,
): SettlementResult {
  const tags = findErrors(order, job);
  if (staple?.result === 'FAIL') tags.push('타점 이탈');

  const price = orderPrice(order);
  let revenue: number;
  if (tags.includes('양식 불일치')) revenue = 0;
  else if (tags.length > 0) revenue = round10(price * 0.5);
  else revenue = price;

  const perfectStaple = staple?.result === 'PERFECT';
  const tip = tags.length === 0 ? round10(price * 0.2 * Math.max(0, Math.min(1, patienceRatio))) + (perfectStaple ? 300 : 0) : 0;

  let cost = tags.length * ERROR_TAG_COST;
  if (tags.length > 0) cost += pagesOf(job) * PAPER_WASTE_PER_PAGE;
  // 1회 재시도는 무료, 이후 실패는 누적 감점
  if (staple && staple.misses > 1) cost += (staple.misses - 1) * STAPLE_EXTRA_MISS_COST;

  return {
    orderId: order.id,
    customerName: order.customer.name,
    tags,
    revenue,
    tip,
    cost,
    net: revenue + tip - cost,
    perfect: tags.length === 0 && (!order.staple || perfectStaple),
    staple,
    walkout: false,
  };
}

export function walkoutResult(order: Order): SettlementResult {
  return {
    orderId: order.id,
    customerName: order.customer.name,
    tags: ['대기 초과'],
    revenue: 0,
    tip: 0,
    cost: 0,
    net: 0,
    perfect: false,
    staple: null,
    walkout: true,
  };
}

const COLOR_LABEL = { mono: '흑백', color: '컬러' } as const;
const DUPLEX_LABEL = { simplex: '단면', duplex: '양면' } as const;
const PAPER_LABEL = { A4: 'A4', A3: 'A3', special: '특수' } as const;

/** 출력 결과 매칭표: 주문 vs 실제 출력 (출력이 끝난 뒤 검수판에 표시) */
export interface MatchRow {
  key: string;
  label: string;
  want: string;
  got: string;
  ok: boolean;
}

export function buildMatchRows(order: Order, job: PrintSettings): MatchRow[] {
  const got = job.formId ? getForm(job.formId).name : '미선택';
  return [
    { key: 'form', label: '양식', want: getForm(order.formId).name, got, ok: job.formId === order.formId },
    { key: 'color', label: '색상', want: COLOR_LABEL[order.color], got: COLOR_LABEL[job.color], ok: job.color === order.color },
    { key: 'duplex', label: '면', want: DUPLEX_LABEL[order.duplex], got: DUPLEX_LABEL[job.duplex], ok: job.duplex === order.duplex },
    { key: 'paper', label: '용지', want: PAPER_LABEL[order.paper], got: PAPER_LABEL[job.paper], ok: job.paper === order.paper },
    { key: 'copies', label: '부수', want: `${order.copies}부`, got: `${job.copies}부`, ok: job.copies === order.copies },
  ];
}

export const SETTING_LABELS = { color: { mono: '흑백', color: '컬러' }, duplex: { simplex: '단면', duplex: '양면' }, paper: { A4: 'A4', A3: 'A3', special: '특수' } } as const;

/** 요구 조건 체크리스트 (인쇄 검수판) */
export interface CheckItem {
  key: string;
  label: string;
  want: string;
  ok: boolean;
  hint?: string;
}


export function buildChecklist(order: Order, s: PrintSettings): CheckItem[] {
  const want = getForm(order.formId).name;
  const picked = s.formId ? getForm(s.formId) : null;
  const items: CheckItem[] = [
    {
      key: 'form',
      label: '양식',
      want,
      ok: s.formId === order.formId,
      hint: !picked ? '서식을 선택하세요' : picked.trapOf === order.formId ? `함정! ${picked.name}은(는) 다른 양식` : s.formId !== order.formId ? `${picked.name} 선택됨` : undefined,
    },
    { key: 'color', label: '색상', want: COLOR_LABEL[order.color], ok: s.color === order.color, hint: s.color !== order.color ? `현재 ${COLOR_LABEL[s.color]}` : undefined },
    { key: 'duplex', label: '면', want: DUPLEX_LABEL[order.duplex], ok: s.duplex === order.duplex, hint: s.duplex !== order.duplex ? `현재 ${DUPLEX_LABEL[s.duplex]}` : undefined },
    { key: 'paper', label: '용지', want: PAPER_LABEL[order.paper], ok: s.paper === order.paper, hint: s.paper !== order.paper ? `현재 ${PAPER_LABEL[s.paper]}` : undefined },
    { key: 'copies', label: '부수', want: `${order.copies}부`, ok: s.copies === order.copies, hint: s.copies !== order.copies ? `현재 ${s.copies}부` : undefined },
  ];
  return items;
}

export function formatWon(n: number): string {
  const sign = n < 0 ? '-' : '';
  return `${sign}₩${Math.abs(Math.round(n)).toLocaleString('ko-KR')}`;
}
