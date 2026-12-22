import { describe, expect, it } from 'vitest';
import { createInitialState, DAY_LENGTH, DEFAULT_SETTINGS, FINISHER_DELAY, gameReducer, type GameAction, type GameState } from './gameMachine';
import { generateOrder, GREET_SECONDS, patienceFor } from '../data/orders';
import { withRng } from '../utils/rng';
import { defaultCareer } from '../utils/career';
import type { Order } from '../types';

const run = (s: GameState, ...actions: GameAction[]) => actions.reduce(gameReducer, s);
const tickFor = (s: GameState, seconds: number, step = 0.05) => {
  let st = s;
  for (let t = 0; t < seconds; t += step) st = gameReducer(st, { type: 'TICK', dt: step });
  return st;
};
const started = (career = defaultCareer()) => run(createInitialState(), { type: 'START_DAY', day: 1, dateKey: '2026-12-21', career });
/** 첫 손님이 서 있는 상태. 주문 종류는 테스트가 정함 */
const withActive = (patch: Partial<Order> = {}, s = tickFor(started(), 1.6)): GameState => {
  const o = s.active!;
  const kind = patch.kind ?? 'print';
  return { ...s, active: { ...o, kind, original: kind === 'print' ? undefined : 'customer', greet: 0, ...patch } };
};

/** 활성 주문에 맞게 설정 (복사·스캔은 원본까지 올림) */
function configureFor(s: GameState): GameState {
  const o = s.active!;
  let st = s;
  if (o.kind === 'print') st = run(st, { type: 'SELECT_FORM', formId: o.formId });
  else st = run(st, { type: 'SET_MODE', mode: o.kind }, { type: 'RECEIVE' }, { type: 'PLACE' });
  st = run(st, { type: 'SET_COLOR', color: o.color }, { type: 'SET_DUPLEX', duplex: o.duplex }, { type: 'SET_PAPER', paper: o.paper });
  return run(st, { type: 'ADJUST_COPIES', delta: o.copies - st.settings.copies });
}
/** 손님 n명이 연달아 도착한 상태 (첫 손님이 카운터) */
const guests = (n: number) => {
  let s = tickFor(started(), 1.6);
  for (let i = 1; i < n; i++) s = tickFor({ ...s, nextArrivalIn: 0.1 }, 0.2);
  return s;
};
const finishPrint = (s: GameState) => tickFor(s, s.spool!.duration + 0.1);
const perfectHit = (s: GameState) => run({ ...s, staple: { ...s.staple!, t: 0.5 / s.staple!.speed } }, { type: 'STAPLE_HIT' });

describe('주문 생성', () => {
  it('같은 시드 → 같은 주문 (일일 랭킹 공정성)', () => {
    const [a] = withRng(42, (r) => generateOrder(r, 3, 1));
    const [b] = withRng(42, (r) => generateOrder(r, 3, 1));
    expect(a).toEqual(b);
  });
  it('라벨지는 특수용지 · 스테이플 없음, 스캔은 1부 · 제본 없음', () => {
    for (let seed = 0; seed < 400; seed++) {
      const [o] = withRng(seed, (r) => generateOrder(r, 5, 1));
      if (o.formId === 'label') {
        expect(o.paper).toBe('special');
        expect(o.staple).toBe(false);
      }
      if (o.kind === 'scan') {
        expect(o.copies).toBe(1);
        expect(o.staple).toBe(false);
      }
      expect(o.original === undefined).toBe(o.kind === 'print');
      expect(o.copies).toBeGreaterThanOrEqual(1);
      expect(o.chat.length).toBeGreaterThan(0);
    }
  });
  it('제안서는 대량 주문', () => {
    const proposals = [];
    for (let seed = 0; seed < 600; seed++) {
      const [o] = withRng(seed, (r) => generateOrder(r, 1, 1));
      if (o.kind === 'print' && o.formId === 'proposal') proposals.push(o.copies);
    }
    expect(proposals.length).toBeGreaterThan(10);
    expect(Math.min(...proposals)).toBeGreaterThanOrEqual(10);
  });
  it('복사·스캔 주문이 섞여 나옴', () => {
    const kinds = new Set<string>();
    for (let seed = 0; seed < 200; seed++) kinds.add(withRng(seed, (r) => generateOrder(r, 1, 1))[0].kind);
    expect([...kinds].sort()).toEqual(['copy', 'print', 'scan']);
  });
  it('인내심이 넉넉해짐', () => {
    expect(patienceFor(1)).toBe(60);
  });
});

describe('손님 대사', () => {
  it('한마디 하는 동안은 인내심이 줄지 않고, 끝나면 요청이 뜸', () => {
    let s = tickFor(started(), 1.6);
    const p = s.active!.patience;
    expect(s.active!.greet).toBeGreaterThan(0);
    s = tickFor(s, GREET_SECONDS - 0.3);
    expect(s.active!.patience).toBe(p);
    s = tickFor(s, 1);
    expect(s.active!.greet).toBe(0);
    expect(s.active!.patience).toBeLessThan(p);
  });
  it('말풍선을 누르면 바로 요청으로', () => {
    const s = run(tickFor(started(), 1.6), { type: 'SKIP_GREET' });
    expect(s.active!.greet).toBe(0);
  });
});

describe('상태 머신', () => {
  it('TITLE → START_DAY → 손님 도착 → ORDER_ACTIVE', () => {
    const s = tickFor(started(), 1.6);
    expect(s.phase).toBe('ORDER_ACTIVE');
    expect(s.active).not.toBeNull();
  });

  it('설정 변경 시 CONFIGURING, 인쇄 시 SPOOLING + 기본값 복귀', () => {
    let s = withActive();
    s = run(s, { type: 'SELECT_FORM', formId: s.active!.formId });
    expect(s.phase).toBe('CONFIGURING');
    s = run(s, { type: 'PRINT' });
    expect(s.phase).toBe('SPOOLING');
    expect(s.settings).toEqual(DEFAULT_SETTINGS);
    expect(s.job?.formId).toBe(s.printing!.formId);
    expect(s.active).toBeNull();
  });

  it('서식 미선택 인쇄는 거부', () => {
    const s = run(withActive(), { type: 'PRINT' });
    expect(s.phase).toBe('ORDER_ACTIVE');
    expect(s.notice?.text).toContain('서식');
  });

  it('출력 → 제본 → 완성품 → 손님에게 건네야 정산', () => {
    let s = configureFor(withActive({ staple: true, copies: 2 }));
    const original = s.active!;
    s = finishPrint(run(s, { type: 'PRINT' }));
    expect(s.phase).toBe('STAPLING');
    s = perfectHit(s);
    expect(s.ready.map((r) => r.order.id)).toEqual([original.id]);
    expect(s.revenue).toBe(0);
    s = run(s, { type: 'HANDOFF' });
    expect(s.ready).toEqual([]);
    expect(s.settlement?.tags).toEqual([]);
    expect(s.settlement?.staple?.result).toBe('PERFECT');
    expect(s.revenue).toBeGreaterThan(0);
    expect(s.handoff?.order.id).toBe(original.id);
    expect(s.handoff?.line.length).toBeGreaterThan(0);
    // 반응은 누르지 않아도 사라짐
    s = tickFor(s, 3);
    expect(s.handoff).toBeNull();
  });

  it('제본이 없는 주문은 바로 완성품으로', () => {
    let s = configureFor(withActive({ staple: false }));
    s = finishPrint(run(s, { type: 'PRINT' }));
    expect(s.staple).toBeNull();
    expect(s.ready.length).toBe(1);
  });

  it('인내심 소진 시 대기 초과로 이탈', () => {
    let s = withActive();
    s = tickFor(s, s.active!.patienceMax + 0.2);
    expect(s.log.some((r) => r.walkout)).toBe(true);
  });

  it('퇴근 시간 후 DAY_END, 지갑에 순매출 적립', () => {
    let s = started({ ...defaultCareer(), wallet: 1000 });
    for (let i = 0; i < (DAY_LENGTH + 90) * 10 && s.phase !== 'DAY_END'; i++) s = gameReducer(s, { type: 'TICK', dt: 0.1 });
    expect(s.phase).toBe('DAY_END');
    expect(s.dayResult?.day).toBe(1);
    expect(s.dayResult?.wallet).toBe(Math.max(0, 1000 + s.dayResult!.net));
  });

  it('일시정지 중에는 시간이 흐르지 않음', () => {
    const s = run(started(), { type: 'TOGGLE_PAUSE' }, { type: 'TICK', dt: 0.1 });
    expect(s.clock).toBe(0);
  });
});

describe('복사 · 스캔', () => {
  it('원본을 받아 스캐너에 올려야 복사 가능', () => {
    let s = withActive({ kind: 'copy', staple: false });
    s = run(s, { type: 'SET_MODE', mode: 'copy' }, { type: 'PRINT' });
    expect(s.notice?.text).toContain('원본');
    expect(s.spool).toBeNull();
    s = run(s, { type: 'RECEIVE' });
    expect(s.held).toBe(s.active!.id);
    expect(s.active!.original).toBe('hand');
    s = run(s, { type: 'PLACE' });
    expect(s.glass).toBe(s.active!.id);
    s = configureFor(s);
    const id = s.active!.id;
    s = finishPrint(run(s, { type: 'PRINT' }));
    expect(s.glass).toBeNull();
    expect(s.ready[0].order.id).toBe(id);
    expect(s.ready[0].order.original).toBe('out');
    s = run(s, { type: 'HANDOFF' });
    expect(s.settlement?.tags).toEqual([]);
  });

  it('스캔은 종이와 토너를 쓰지 않음', () => {
    let s = configureFor(withActive({ kind: 'scan', staple: false, copies: 1, paper: 'A4' }));
    const before = { paper: s.paper, toner: s.toner };
    s = finishPrint(run(s, { type: 'PRINT' }));
    expect(s.paper).toEqual(before.paper);
    expect(s.toner).toEqual(before.toner);
    expect(run(s, { type: 'HANDOFF' }).settlement?.tags).toEqual([]);
  });

  it('작업 종류를 틀리면 작업 불일치', () => {
    let s = withActive({ kind: 'copy', staple: false });
    s = run(s, { type: 'RECEIVE' }, { type: 'PLACE' }, { type: 'SET_MODE', mode: 'scan' });
    s = run(finishPrint(run(s, { type: 'PRINT' })), { type: 'HANDOFF' });
    expect(s.settlement?.tags).toContain('작업 불일치');
    expect(s.settlement?.revenue).toBe(0);
  });

  it('스캐너에 다른 원본이 있으면 올릴 수 없고, 집어 들 수 있음', () => {
    let s = withActive({ kind: 'copy' });
    s = run(s, { type: 'RECEIVE' }, { type: 'PLACE' });
    s = { ...s, held: 99 };
    expect(run(s, { type: 'PLACE' }).notice?.text).toContain('원본이 있어요');
    s = run({ ...s, held: null }, { type: 'LIFT' });
    expect(s.glass).toBeNull();
    expect(s.held).toBe(s.active!.id);
  });
});

describe('주문 대기와 병행 작업', () => {
  it('주문별 설정 보존', () => {
    let s = configureFor(withActive({}, guests(3)));
    const draft = s.settings;
    expect(s.queue.length).toBe(2);
    s = run(s, { type: 'PICK', id: 2 }, { type: 'ADJUST_COPIES', delta: 2 }, { type: 'PICK', id: 1 });
    expect(s.settings).toEqual(draft);
  });
  it('다음 작업 출력 중 첫 작업을 제본', () => {
    let s = configureFor(withActive({ staple: true }, guests(2)));
    s = finishPrint(run(s, { type: 'PRINT' }));
    s = { ...s, active: { ...s.active!, kind: 'print', original: undefined, greet: 0 } };
    s = run(configureFor(s), { type: 'PRINT' });
    expect(s.tray[0].order.id).toBe(1);
    s = perfectHit(s);
    expect(s.tray.length).toBe(0);
    expect(s.ready[0].order.id).toBe(1);
    expect(s.printing?.id).toBe(2);
  });
  it('용지 걸림은 눌러서 빼면 재개', () => {
    let s = run({ ...configureFor(withActive({ staple: false, copies: 3 })), runs: 3 }, { type: 'PRINT' });
    s = tickFor(s, s.spool!.duration * 0.6);
    expect(s.fault).toBe('jam');
    expect(tickFor(s, 1).spool).toEqual(s.spool);
    s = finishPrint(run(s, { type: 'FIX', fault: 'jam' }));
    expect(s.spool).toBeNull();
    expect(s.ready.length).toBe(1);
  });
});

describe('소모품', () => {
  it('용지가 떨어지면 멈추고, 급지대를 채우면 재개', () => {
    let s = configureFor(withActive({ staple: false, copies: 5, paper: 'A4' }));
    s = run({ ...s, paper: { ...s.paper, A4: 2 } }, { type: 'PRINT' });
    s = tickFor(s, s.spool!.duration);
    expect(s.fault).toBe('paper');
    expect(s.paper.A4).toBe(0);
    expect(s.spool!.fed).toBe(2);
    s = run(s, { type: 'REFILL_PAPER', paper: 'A4' });
    expect(s.fault).toBeNull();
    expect(s.paperStock.A4).toBe(0);
    s = finishPrint(s);
    expect(s.ready.length).toBe(1);
    expect(s.paper.A4).toBe(60 - 3);
  });
  it('빈 급지대로는 시작하지 않음', () => {
    const s = run({ ...configureFor(withActive({ paper: 'A4' })), paper: { A4: 0, A3: 30, special: 20 } }, { type: 'PRINT' });
    expect(s.spool).toBeNull();
    expect(s.notice?.text).toContain('급지대');
  });
  it('용지 묶음이 없으면 못 채우고, 주문하면 인턴 옆 선반에 도착', () => {
    let s = run({ ...started(), paper: { A4: 10, A3: 30, special: 20 }, paperStock: { A4: 0, A3: 0, special: 0 } }, { type: 'REFILL_PAPER', paper: 'A4' });
    expect(s.paper.A4).toBe(10);
    expect(s.notice?.text).toContain('주문');
    s = run(s, { type: 'ORDER_PAPER', paper: 'A4' });
    expect(s.costs).toBe(1000);
    s = tickFor(s, 10.2);
    expect(s.paperStock.A4).toBe(1);
    s = run(s, { type: 'REFILL_PAPER', paper: 'A4' });
    expect(s.paper.A4).toBe(60);
    expect(s.paperStock.A4).toBe(0);
  });
  it('원본을 끌어 스캐너에 바로 올리고, 다시 돌려줄 수 있음', () => {
    let s = run(withActive({ kind: 'copy' }), { type: 'PLACE_ORIGINAL' });
    expect(s.glass).toBe(s.active!.id);
    expect(s.active!.original).toBe('glass');
    s = run(s, { type: 'RETURN_ORIGINAL' });
    expect(s.glass).toBeNull();
    expect(s.active!.original).toBe('customer');
  });
  it('토너는 주문 → 배송 → 교체', () => {
    let s = started();
    s = run(s, { type: 'REPLACE_TONER', channel: 'm' });
    expect(s.toner.m).toBe(58);
    expect(s.notice?.text).toContain('예비');
    s = run(s, { type: 'ORDER_TONER', channel: 'm' });
    expect(s.costs).toBe(2000);
    expect(s.deliveries.length).toBe(1);
    s = tickFor(s, 10);
    expect(s.tonerStock.m).toBe(0);
    s = tickFor(s, 5);
    expect(s.tonerStock.m).toBe(1);
    s = run(s, { type: 'REPLACE_TONER', channel: 'm' });
    expect(s.toner.m).toBe(100);
    expect(s.tonerStock.m).toBe(0);
  });
  it('심이 없으면 보충할 때까지 제본물이 유지됨', () => {
    let s = configureFor(withActive({ staple: true }));
    s = finishPrint(run({ ...s, pins: 0 }, { type: 'PRINT' }));
    expect(run(s, { type: 'STAPLE_HIT' }).tray.length).toBe(1);
    expect(run(s, { type: 'RELOAD_PINS' }).pins).toBe(5);
  });
});

describe('장비', () => {
  it('자동 피니셔는 놓쳐도 GOOD 으로 찍음', () => {
    const career = { ...defaultCareer(), upgrades: { ...defaultCareer().upgrades, finisher: true } };
    let s = configureFor(withActive({ staple: true }, tickFor(started(career), 1.6)));
    s = finishPrint(run(s, { type: 'PRINT' }));
    expect(s.staple).not.toBeNull();
    s = tickFor(s, FINISHER_DELAY + 0.1);
    expect(s.ready[0].staple?.result).toBe('GOOD');
  });
  it('더 좋은 복합기는 빠르고 걸림이 없음', () => {
    const base = configureFor(withActive({ staple: false, copies: 4 }));
    const pro = { ...base, upgrades: { ...base.upgrades, pro: true }, runs: 3 };
    const a = run(base, { type: 'PRINT' });
    const b = run(pro, { type: 'PRINT' });
    expect(b.spool!.duration).toBeCloseTo(a.spool!.duration * 0.6);
    expect(tickFor(b, b.spool!.duration * 0.6).fault).toBeNull();
  });
});

describe('추가 요청', () => {
  it('긴급 주문과 추가 부수는 해당 주문에만 적용', () => {
    let s = tickFor({ ...started(), orderCounter: 5 }, 1.6);
    expect(s.active?.urgent).toBe(true);
    s = tickFor({ ...s, active: { ...s.active!, id: 8, copies: 1, urgent: false, kind: 'print', greet: 0 } }, 3);
    expect(s.active?.copies).toBe(2);
    expect(s.active?.revised).toBe(true);
    expect(tickFor(s, 3).active?.copies).toBe(2);
  });
});

it('제본 재시도 성공 시 이전 빗나감 알림 제거', () => {
  let s = configureFor(withActive({ staple: true }));
  s = finishPrint(run(s, { type: 'PRINT' }));
  s = run({ ...s, staple: { ...s.staple!, t: 0 } }, { type: 'STAPLE_HIT' });
  expect(s.notice?.text).toContain('빗나감');
  s = perfectHit(s);
  expect(s.notice).toBeNull();
  expect(s.ready[0].staple?.result).toBe('PERFECT');
});

describe('접수와 수령',()=>{
  it('다섯 부 추가와 상한',()=>{
    let s=run(withActive(),{type:'ADJUST_COPIES',delta:5});
    expect(s.settings.copies).toBe(6);
    s=run(s,{type:'ADJUST_COPIES',delta:23},{type:'ADJUST_COPIES',delta:5});
    expect(s.settings.copies).toBe(30);
  });
  it('동시에 방문한 직원의 신원이 겹치지 않음',()=>{
    const s=guests(5);
    expect(new Set([s.active!,...s.queue].map(o=>o.customer.id)).size).toBe(5);
  });
  it('세 수령 자리를 유지하고 해당 손님에게만 전달',()=>{
    let s=guests(4);
    for(let i=0;i<3;i++){
      s=finishPrint(run(configureFor(withActive({staple:false,formId:'draft',copies:1},s)),{type:'PRINT'}));
    }
    expect(s.ready.map(r=>r.order.bay)).toEqual([0,1,2]);
    expect(run(configureFor(withActive({},s)),{type:'PRINT'}).spool).toBeNull();
    const wrong=run(s,{type:'HANDOFF',id:2,recipient:3});
    expect(wrong.ready).toEqual(s.ready);
    expect(wrong.log.length).toBe(0);
    s=run(wrong,{type:'HANDOFF',id:2,recipient:2});
    expect(s.notice).toBeNull();
    expect(s.ready.map(r=>r.order.bay)).toEqual([0,2]);
    expect(s.settlement?.orderId).toBe(2);
    expect(run(configureFor(withActive({},s)),{type:'PRINT'}).printing?.bay).toBe(1);
  });
});

describe('작업 효과음',()=>{
  it('서식 선택과 실제 급지 횟수에 맞춰 소리 재생',()=>{
    const s=configureFor(withActive({kind:'print',formId:'draft',copies:3,duplex:'simplex'}));
    expect(s.fx.some(f=>f.kind==='leaf')).toBe(true);
    expect(finishPrint(run(s,{type:'PRINT'})).fx.filter(f=>f.kind==='roller')).toHaveLength(3);
  });
  it('스캔은 급지음 없이 진행',()=>{
    const s=configureFor(withActive({kind:'scan',copies:1,staple:false}));
    expect(finishPrint(run(s,{type:'PRINT'})).fx.some(f=>f.kind==='roller')).toBe(false);
  });
});
