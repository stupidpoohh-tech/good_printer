import { describe, expect, it } from 'vitest';
import { buildChecklist, evaluateOrder, gaugePosition, judgeStaple, lackingToner, orderPrice, pagesOf, tonerUsage } from './scoring';
import { CUSTOMERS } from '../data/orders';
import type { Order, PrintSettings } from '../types';

const order = (patch: Partial<Order> = {}): Order => ({
  id: 1,
  tint: 0,
  kind: 'print',
  chat: '',
  greet: 0,
  customer: CUSTOMERS[0],
  formId: 'expense',
  color: 'mono',
  duplex: 'duplex',
  paper: 'A4',
  copies: 2,
  staple: true,
  patience: 30,
  patienceMax: 40,
  speech: '',
  tags: [],
  ...patch,
});

const job = (patch: Partial<PrintSettings> = {}): PrintSettings => ({ mode: 'print', formId: 'expense', color: 'mono', duplex: 'duplex', paper: 'A4', copies: 2, ...patch });

describe('가격/페이지', () => {
  it('양면은 페이지 2배', () => {
    expect(pagesOf({ copies: 3, duplex: 'duplex' })).toBe(6);
    expect(pagesOf({ copies: 3, duplex: 'simplex' })).toBe(3);
  });
  it('지출결의서 2부 양면 흑백 + 스테이플', () => {
    // 800 + 150 * 4 + 300
    expect(orderPrice(order())).toBe(1700);
  });
});

describe('스테이플 게이지', () => {
  it('삼각파는 0~1 사이 왕복', () => {
    expect(gaugePosition(0, 1)).toBe(0);
    expect(gaugePosition(0.5, 1)).toBeCloseTo(0.5);
    expect(gaugePosition(1, 1)).toBeCloseTo(1);
    expect(gaugePosition(1.5, 1)).toBeCloseTo(0.5);
    expect(gaugePosition(2, 1)).toBeCloseTo(0);
  });
  it('판정 구간 GOOD / PERFECT / GOOD', () => {
    expect(judgeStaple(0.5)).toBe('PERFECT');
    expect(judgeStaple(0.54)).toBe('PERFECT');
    expect(judgeStaple(0.4)).toBe('GOOD');
    expect(judgeStaple(0.62)).toBe('GOOD');
    expect(judgeStaple(0.1)).toBe('MISS');
    expect(judgeStaple(0.95)).toBe('MISS');
  });
});

describe('정산', () => {
  it('완벽 처리 시 매출 전액 + 팁', () => {
    const r = evaluateOrder(order(), job(), { result: 'PERFECT', misses: 0 }, 1);
    expect(r.tags).toEqual([]);
    expect(r.revenue).toBe(1700);
    expect(r.tip).toBe(340 + 300);
    expect(r.cost).toBe(0);
    expect(r.perfect).toBe(true);
  });
  it('양식 불일치는 매출 0', () => {
    const r = evaluateOrder(order(), job({ formId: 'expense_old' }), { result: 'GOOD', misses: 0 }, 1);
    expect(r.tags).toContain('양식 불일치');
    expect(r.revenue).toBe(0);
    expect(r.tip).toBe(0);
  });
  it('원인 태그: 양면 누락 / 부수 오차', () => {
    const r = evaluateOrder(order(), job({ duplex: 'simplex', copies: 3 }), { result: 'GOOD', misses: 0 }, 1);
    expect(r.tags).toEqual(['양면 누락', '부수 오차']);
    expect(r.revenue).toBe(850);
    expect(r.cost).toBe(2 * 200 + 3 * 30);
  });
  it('스테이플: 1회 재시도 무료, 이후 누적 감점, FAIL은 타점 이탈', () => {
    expect(evaluateOrder(order(), job(), { result: 'GOOD', misses: 1 }, 1).cost).toBe(0);
    expect(evaluateOrder(order(), job(), { result: 'GOOD', misses: 2 }, 1).cost).toBe(300);
    const fail = evaluateOrder(order(), job(), { result: 'FAIL', misses: 3 }, 1);
    expect(fail.tags).toEqual(['타점 이탈']);
    expect(fail.cost).toBe(200 + 4 * 30 + 600);
  });
});

describe('복사 · 스캔', () => {
  it('작업 종류가 다르면 매출 0', () => {
    const r = evaluateOrder(order({ kind: 'copy' }), job({ formId: null }), { result: 'GOOD', misses: 0 }, 1);
    expect(r.tags).toContain('작업 불일치');
    expect(r.revenue).toBe(0);
  });
  it('복사는 서식을 보지 않음', () => {
    const r = evaluateOrder(order({ kind: 'copy' }), job({ mode: 'copy', formId: null }), { result: 'GOOD', misses: 0 }, 1);
    expect(r.tags).toEqual([]);
  });
  it('스캔은 용지·부수를 보지 않고 종이·토너를 쓰지 않음', () => {
    const o = order({ kind: 'scan', staple: false, copies: 1, paper: 'A4' });
    const r = evaluateOrder(o, job({ mode: 'scan', formId: null, copies: 1, paper: 'A3' }), null, 1);
    expect(r.tags).toEqual([]);
    expect(tonerUsage({ mode: 'scan', copies: 1, duplex: 'duplex', color: 'color', paper: 'A4' })).toEqual({ c: 0, m: 0, y: 0, k: 0 });
  });
  it('대용량 토너는 사용량 절반', () => {
    const a = tonerUsage({ copies: 4, duplex: 'simplex', color: 'mono', paper: 'A4' });
    const b = tonerUsage({ copies: 4, duplex: 'simplex', color: 'mono', paper: 'A4' }, true);
    expect(b.k).toBeCloseTo(a.k / 2);
  });
});

describe('체크리스트 / 토너', () => {
  it('함정 양식 힌트', () => {
    const items = buildChecklist(order(), job({ formId: 'expense_old' }));
    expect(items.find((i) => i.key === 'form')?.ok).toBe(false);
    expect(items.find((i) => i.key === 'form')?.hint).toContain('함정');
  });
  it('토너 부족 채널 감지', () => {
    const usage = tonerUsage({ copies: 10, duplex: 'duplex', color: 'color', paper: 'A3' });
    expect(lackingToner({ c: 100, m: 10, y: 100, k: 100 }, usage)).toEqual(['m']);
  });
});
