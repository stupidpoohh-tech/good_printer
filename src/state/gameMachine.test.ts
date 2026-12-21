import { describe, expect, it } from 'vitest';
import { createInitialState, DAY_LENGTH, DEFAULT_SETTINGS, gameReducer, type GameAction, type GameState } from './gameMachine';
import { generateOrder } from '../data/orders';
import { withRng } from '../utils/rng';

const run = (s: GameState, ...actions: GameAction[]) => actions.reduce(gameReducer, s);
const tickFor = (s: GameState, seconds: number, step = 0.05) => {
  let st = s;
  for (let t = 0; t < seconds; t += step) st = gameReducer(st, { type: 'TICK', dt: step });
  return st;
};
const started = () => run(createInitialState(), { type: 'START_DAY', day: 1, dateKey: '2026-12-21' });

/** 활성 주문에 맞게 설정 */
function configureFor(s: GameState): GameState {
  const o = s.active!;
  let st = run(s, { type: 'SELECT_FORM', formId: o.formId }, { type: 'SET_COLOR', color: o.color }, { type: 'SET_DUPLEX', duplex: o.duplex }, { type: 'SET_PAPER', paper: o.paper });
  st = run(st, { type: 'ADJUST_COPIES', delta: o.copies - st.settings.copies });
  return st;
}

describe('주문 생성', () => {
  it('같은 시드 → 같은 주문 (일일 랭킹 공정성)', () => {
    const [a] = withRng(42, (r) => generateOrder(r, 3, 1));
    const [b] = withRng(42, (r) => generateOrder(r, 3, 1));
    expect(a).toEqual(b);
  });
  it('라벨지는 특수용지 · 스테이플 없음', () => {
    for (let seed = 0; seed < 300; seed++) {
      const [o] = withRng(seed, (r) => generateOrder(r, 5, 1));
      if (o.formId === 'label') {
        expect(o.paper).toBe('special');
        expect(o.staple).toBe(false);
      }
      expect(o.copies).toBeGreaterThanOrEqual(1);
    }
  });
});

describe('상태 머신', () => {
  it('TITLE → START_DAY → 손님 도착 → ORDER_ACTIVE', () => {
    const s = tickFor(started(), 1.2);
    expect(s.phase).toBe('ORDER_ACTIVE');
    expect(s.active).not.toBeNull();
  });

  it('설정 변경 시 CONFIGURING, 인쇄 시 SPOOLING + 기본값 복귀', () => {
    let s = tickFor(started(), 1.2);
    s = run(s, { type: 'SELECT_FORM', formId: s.active!.formId });
    expect(s.phase).toBe('CONFIGURING');
    s = run(s, { type: 'PRINT' });
    expect(s.phase).toBe('SPOOLING');
    expect(s.settings).toEqual(DEFAULT_SETTINGS);
    expect(s.job?.formId).toBe(s.active!.formId);
  });

  it('결과는 다음 주문 설정을 시작하면 내려감', () => {
    let s = configureFor(tickFor(started(), 1.2));
    s = run(s, { type: 'PRINT' });
    expect(s.resultView).toBeNull();
    s = tickFor(s, 1.05);
    if (s.phase === 'STAPLING') s = run(s, { type: 'STAPLE_HIT' }, { type: 'STAPLE_HIT' }, { type: 'STAPLE_HIT' });
    expect(s.resultView).not.toBeNull();
    s = tickFor(s, 1.6);
    s = run(s, { type: 'TOGGLE_COLOR' });
    expect(['SPOOLING', 'STAPLING', 'SETTLEMENT']).not.toContain(s.phase);
    expect(s.resultView).toBeNull();
  });

  it('서식 미선택 인쇄는 거부', () => {
    const s = run(tickFor(started(), 1.2), { type: 'PRINT' });
    expect(s.phase).toBe('ORDER_ACTIVE');
    expect(s.notice?.text).toContain('서식');
  });

  it('스풀링 → (스테이플) → 정산 → 다음 주문', () => {
    let s = configureFor(tickFor(started(), 1.2));
    const needsStaple = s.active!.staple;
    s = tickFor(run(s, { type: 'PRINT' }), 1.05);
    if (needsStaple) {
      expect(s.phase).toBe('STAPLING');
      // 게이지가 PERFECT 구간(0.5)에 올 때까지 진행
      while (Math.abs(((s.staple!.t * s.staple!.speed) % 2) - 0.5) > 0.03) s = gameReducer(s, { type: 'TICK', dt: 0.01 });
      s = run(s, { type: 'STAPLE_HIT' });
    }
    expect(s.phase).toBe('SETTLEMENT');
    expect(s.settlement?.tags).toEqual([]);
    // 출력이 끝난 뒤에만 매칭 결과가 생김
    expect(s.resultView?.result.orderId).toBe(s.active!.id);
    expect(s.resultView?.job?.formId).toBe(s.active!.formId);
    expect(s.revenue).toBeGreaterThan(0);
    s = tickFor(s, 1.6);
    expect(['ORDER_ACTIVE', 'CONFIGURING']).toContain(s.phase);
    expect(s.settlement).not.toBeNull();
  });

  it('인내심 소진 시 대기 초과로 이탈', () => {
    let s = tickFor(started(), 1.2);
    s = tickFor(s, s.active!.patienceMax + 0.2);
    expect(s.log.some((r) => r.walkout)).toBe(true);
  });

  it('영업 종료 후 DAY_END', () => {
    let s = started();
    for (let i = 0; i < (DAY_LENGTH + 60) * 10 && s.phase !== 'DAY_END'; i++) s = gameReducer(s, { type: 'TICK', dt: 0.1 });
    expect(s.phase).toBe('DAY_END');
    expect(s.dayResult?.day).toBe(1);
  });

  it('일시정지 중에는 시간이 흐르지 않음', () => {
    const s = run(started(), { type: 'TOGGLE_PAUSE' }, { type: 'TICK', dt: 0.1 });
    expect(s.clock).toBe(0);
  });

  it('토너 교체 시 비용 차감', () => {
    const s = run(started(), { type: 'REFILL_TONER', channel: 'm' });
    expect(s.toner.m).toBe(100);
    expect(s.costs).toBe(2000);
  });
});
