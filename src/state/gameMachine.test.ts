import { describe, expect, it } from 'vitest';
import { CLOSING_GRACE, createInitialState, DAY_LENGTH, DEFAULT_SETTINGS, FINISHER_DELAY, gameReducer, liveOrders, type GameAction, type GameState } from './gameMachine';
import { CUSTOMERS, generateOrder, GREET_SECONDS, patienceFor } from '../data/orders';
import { withRng } from '../utils/rng';
import { defaultCareer } from '../utils/career';
import type { Order } from '../types';

const run = (s: GameState, ...actions: GameAction[]) => actions.reduce(gameReducer, s);
const tickFor = (s: GameState, seconds: number, step = 0.05) => {
  let st = s;
  for (let t = 0; t < seconds; t += step) st = gameReducer(st, { type: 'TICK', dt: step });
  return st;
};
const started = (career = defaultCareer(), day = 1) => run(createInitialState(), { type: 'START_DAY', day, dateKey: '2026-12-21', career });
/** 첫 손님이 서 있는 상태. 주문 종류는 테스트가 정함 */
const withActive = (patch: Partial<Order> = {}, s = tickFor(started(), 1.6)): GameState => {
  const o = s.active!;
  const kind = patch.kind ?? 'print';
  return { ...s, active: { ...o, kind, scanFirst:false, original: kind === 'print' ? undefined : 'customer', greet: 0, ...patch } };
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
const guests = (n: number, day = 1) => {
  let s = tickFor(started(defaultCareer(), day), 1.6);
  for (let i = 1; i < n; i++) s = tickFor({ ...s, nextArrivalIn: 0.1 }, 0.2);
  return s;
};
const finishPrint = (s: GameState) => tickFor(s, s.spool!.duration + 0.1);
const perfectHit = (s: GameState) => run({ ...s, gauge: { ...s.gauge!, t: 0.5 / s.gauge!.speed } }, { type: 'STAPLE_HIT' });
/** 배출구의 서류를 스테이플러로 */
const toStapler = (s: GameState) => run(s, { type: 'MOVE_DOC', id: s.docs.find((d) => d.at === 'outlet')!.order.id, to: 'stapler' });

describe('주문 생성', () => {
  it('같은 시드 → 같은 주문 (일일 랭킹 공정성)', () => {
    const [a] = withRng(42, (r) => generateOrder(r, 3, 1));
    const [b] = withRng(42, (r) => generateOrder(r, 3, 1));
    expect(a).toEqual(b);
  });
  it('라벨지는 A4 · 스테이플 없음, 스캔은 1부 · 제본 없음', () => {
    for (let seed = 0; seed < 400; seed++) {
      const [o] = withRng(seed, (r) => generateOrder(r, 5, 1));
      if (o.formId === 'label') {
        expect(o.paper).toBe('A4');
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
  // 규칙 변경: 날짜별 해금으로 DAY 1~2 는 대량 인쇄가 작게 나옴 → 대량 확인은 DAY 3 기준
  it('제안서는 대량 주문 (DAY 3~)', () => {
    const proposals = [];
    for (let seed = 0; seed < 600; seed++) {
      const [o] = withRng(seed, (r) => generateOrder(r, 3, 1));
      if (o.kind === 'print' && o.formId === 'proposal') proposals.push(o.copies);
    }
    expect(proposals.length).toBeGreaterThan(10);
    expect(Math.min(...proposals)).toBeGreaterThanOrEqual(10);
  });
  // 규칙 변경: 복사·스캔은 DAY 3 에 해금 → DAY 3 기준으로 확인
  it('복사·스캔 주문이 섞여 나옴 (DAY 3~)', () => {
    const kinds = new Set<string>();
    for (let seed = 0; seed < 200; seed++) kinds.add(withRng(seed, (r) => generateOrder(r, 3, 1))[0].kind);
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

  // 규칙 변경: 출력물은 자동으로 제본대에 가지 않고 배출구에 놓임. 플레이어가 스테이플러로 옮겨 찍음
  it('출력 → 배출구 → 스테이플러로 옮겨 찍기 → 손님에게 건네야 정산', () => {
    let s = configureFor(withActive({ staple: true, copies: 2 }));
    const original = s.active!;
    s = finishPrint(run(s, { type: 'PRINT' }));
    expect(s.docs.map((d) => [d.order.id, d.at])).toEqual([[original.id, 'outlet']]);
    expect(s.gauge).toBeNull();
    s = toStapler(s);
    expect(s.phase).toBe('STAPLING');
    s = perfectHit(s);
    expect(s.docs[0].staple?.result).toBe('PERFECT');
    expect(s.revenue).toBe(0);
    s = run(s, { type: 'HANDOFF' });
    expect(s.docs).toEqual([]);
    expect(s.settlement?.tags).toEqual([]);
    expect(s.settlement?.staple?.result).toBe('PERFECT');
    expect(s.revenue).toBeGreaterThan(0);
    expect(s.handoff?.order.id).toBe(original.id);
    expect(s.handoff?.line.length).toBeGreaterThan(0);
    // 반응은 누르지 않아도 사라짐
    s = tickFor(s, 3);
    expect(s.handoff).toBeNull();
  });

  // 규칙 변경: 제본 여부와 관계없이 모든 출력물이 같은 배출구로 나옴
  it('제본이 없는 주문도 같은 배출구로', () => {
    let s = configureFor(withActive({ staple: false }));
    s = finishPrint(run(s, { type: 'PRINT' }));
    expect(s.gauge).toBeNull();
    expect(s.docs.map((d) => d.at)).toEqual(['outlet']);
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
    expect(s.docs[0].order.id).toBe(id);
    expect(s.docs[0].order.original).toBe('out');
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
  // 규칙 변경: 인쇄와 제본 병행은 DAY 5 부터 해금
  it('DAY 5: 다음 작업 출력 중 첫 작업을 제본', () => {
    let s = configureFor(withActive({ staple: true }, guests(2, 5)));
    s = finishPrint(run(s, { type: 'PRINT' }));
    s = toStapler(s);
    s = { ...s, active: { ...s.active!, kind: 'print', original: undefined, greet: 0 } };
    s = run(configureFor(s), { type: 'PRINT' });
    expect(s.docs[0].at).toBe('stapler');
    s = perfectHit(s);
    expect(s.docs[0].staple?.result).toBe('PERFECT');
    expect(s.printing?.id).toBe(2);
  });
  it('용지 걸림은 눌러서 빼면 재개', () => {
    let s = run({ ...configureFor(withActive({ staple: false, copies: 3 })), runs: 3 }, { type: 'PRINT' });
    s = tickFor(s, s.spool!.duration * 0.6);
    expect(s.fault).toBe('jam');
    expect(tickFor(s, 1).spool).toEqual(s.spool);
    s = finishPrint(run(s, { type: 'FIX', fault: 'jam' }));
    expect(s.spool).toBeNull();
    expect(s.docs.length).toBe(1);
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
    expect(s.docs.length).toBe(1);
    expect(s.paper.A4).toBe(60 - 3);
  });
  it('빈 급지대로는 시작하지 않음', () => {
    const s = run({ ...configureFor(withActive({ paper: 'A4' })), paper: { A4: 0, A3: 30 } }, { type: 'PRINT' });
    expect(s.spool).toBeNull();
    expect(s.notice?.text).toContain('급지대');
  });
  it('용지 묶음이 없으면 못 채우고, 주문하면 인턴 옆 선반에 도착', () => {
    let s = run({ ...started(), paper: { A4: 10, A3: 30 }, paperStock: { A4: 0, A3: 0 } }, { type: 'REFILL_PAPER', paper: 'A4' });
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
    s = toStapler(finishPrint(run({ ...s, pins: 0 }, { type: 'PRINT' })));
    const hit = run(s, { type: 'STAPLE_HIT' });
    expect(hit.docs[0].staple).toBeNull();
    expect(hit.docs[0].at).toBe('stapler');
    expect(run(s, { type: 'RELOAD_PINS' }).pins).toBe(5);
  });
});

describe('장비', () => {
  it('자동 피니셔는 놓쳐도 GOOD 으로 찍음', () => {
    const career = { ...defaultCareer(), upgrades: { ...defaultCareer().upgrades, finisher: true } };
    let s = configureFor(withActive({ staple: true }, tickFor(started(career), 1.6)));
    s = toStapler(finishPrint(run(s, { type: 'PRINT' })));
    expect(s.gauge).not.toBeNull();
    s = tickFor(s, FINISHER_DELAY + 0.1);
    expect(s.docs[0].staple?.result).toBe('GOOD');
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
  it('출력 도중 변경된 주문에 한 부만 추가하여 한 묶음으로 정산한다',()=>{
    let s=configureFor(withActive({id:8,copies:2,staple:false}));
    s=finishPrint(run(s,{type:'PRINT'}));
    expect(s.docs[0].order.copies).toBe(3);
    expect(s.docs[0].job.copies).toBe(2);
    const left=s.paper.A4;
    s=run(s,{type:'PRINT'});
    expect(s.job?.copies).toBe(1);
    expect(s.spool?.sheets).toBe(1);
    s=finishPrint(s);
    expect(s.paper.A4).toBe(left-1);
    expect(s.docs).toHaveLength(1);
    expect(s.docs[0].job.copies).toBe(3);
    expect(run(s,{type:'PRINT'}).spool?.sheets).toBe(1);
    expect(run(s,{type:'HANDOFF'}).stats.perfect).toBe(1);
  });
  it('다음 손님의 설정은 추가 출력과 독립적이다',()=>{
    let s=configureFor(withActive({id:8,copies:2,staple:false},guests(2,4)));
    s=finishPrint(run(s,{type:'PRINT'}));
    s=run(s,{type:'ADJUST_COPIES',delta:4});
    const active=s.active?.id, draft=s.settings;
    expect(active).toBeDefined();
    s=finishPrint(run(s,{type:'PICK',id:8},{type:'PRINT'}));
    expect(s.active?.id).toBe(active);
    expect(s.settings).toEqual(draft);
    expect(s.docs[0].job.copies).toBe(3);
  });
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
  s = toStapler(finishPrint(run(s, { type: 'PRINT' })));
  s = run({ ...s, gauge: { ...s.gauge!, t: 0 } }, { type: 'STAPLE_HIT' });
  expect(s.notice?.text).toContain('빗나감');
  s = perfectHit(s);
  expect(s.notice).toBeNull();
  expect(s.docs[0].staple?.result).toBe('PERFECT');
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
  // 규칙 변경: 세 자리 병행은 DAY 5 부터. 배출구 서류는 카운터로 옮겨야 다음 출력이 가능
  it('DAY 5: 세 수령 자리를 유지하고 해당 손님에게만 전달',()=>{
    let s=guests(4,5);
    for(let i=0;i<3;i++){
      s=finishPrint(run(configureFor(withActive({kind:'print',staple:false,formId:'draft',copies:1},s)),{type:'PRINT'}));
      s=run(s,{type:'MOVE_DOC',id:i+1,to:'counter'});
    }
    expect(s.docs.map(r=>r.order.bay)).toEqual([0,1,2]);
    expect(run(configureFor(withActive({kind:'print'},s)),{type:'PRINT'}).spool).toBeNull();
    const wrong=run(s,{type:'HANDOFF',id:2,recipient:3});
    expect(wrong.docs).toEqual(s.docs);
    expect(wrong.log.length).toBe(0);
    s=run(wrong,{type:'HANDOFF',id:2,recipient:2});
    expect(s.notice).toBeNull();
    expect(s.docs.map(r=>r.order.bay)).toEqual([0,2]);
    expect(s.settlement?.orderId).toBe(2);
    expect(run(configureFor(withActive({kind:'print'},s)),{type:'PRINT'}).printing?.bay).toBe(1);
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

describe('주문 색상', () => {
  it('활성 주문끼리 색이 겹치지 않고, 정해진 색은 바뀌지 않음', () => {
    let s = guests(5);
    const tints = [s.active!, ...s.queue].map((o) => o.tint);
    expect(new Set(tints).size).toBe(5);
    const before = Object.fromEntries([s.active!, ...s.queue].map((o) => [o.id, o.tint]));
    s = run(s, { type: 'PICK', id: 3 });
    for (const o of [s.active!, ...s.queue]) expect(o.tint).toBe(before[o.id]);
  });
  it('같은 캐릭터는 항상 같은 색을 사용', () => {
    let s = configureFor(withActive({ kind: 'print', staple: false }));
    const tint = s.active!.tint;
    s = finishPrint(run(s, { type: 'PRINT' }));
    expect(s.docs[0].order.tint).toBe(tint);
    s = tickFor(run(s, { type: 'HANDOFF' }), 3);
    expect(s.handoff).toBeNull();
    s = tickFor({ ...s, queue: [], nextArrivalIn: 0.05 }, 0.2);
    for(const o of liveOrders(s))expect(o.tint).toBe(CUSTOMERS.indexOf(o.customer));
  });
  it('이탈한 손님의 색도 반납', () => {
    let s = withActive();
    const tint = s.active!.tint;
    s = tickFor(s, s.active!.patienceMax + 3.5);
    expect(s.active?.tint === tint ? s.active.id !== 1 : true).toBe(true);
    expect(liveOrders(s).filter((o) => o.tint === tint).every((o) => o.id !== 1)).toBe(true);
  });
});

describe('자유 스테이플과 평가', () => {
  it('필요 없는 서류를 찍으면 불필요한 제본', () => {
    let s = configureFor(withActive({ kind: 'print', staple: false, copies: 2 }));
    s = perfectHit(toStapler(finishPrint(run(s, { type: 'PRINT' }))));
    s = run(s, { type: 'HANDOFF' });
    expect(s.settlement?.tags).toEqual(['불필요한 제본']);
    expect(s.handoff?.line).toContain('낱장');
  });
  it('필요한 서류를 그대로 건네면 제본 누락', () => {
    let s = configureFor(withActive({ kind: 'print', staple: true, copies: 2 }));
    s = run(finishPrint(run(s, { type: 'PRINT' })), { type: 'HANDOFF' });
    expect(s.settlement?.tags).toEqual(['제본 누락']);
    expect(s.settlement?.perfect).toBe(false);
    expect(s.handoff?.line).toContain('찍어주시면');
  });
  it('찍을 필요가 있어도 타이밍은 따로 평가 (GOOD 은 감점 없음)', () => {
    let s = configureFor(withActive({ kind: 'print', staple: true, copies: 2 }));
    s = toStapler(finishPrint(run(s, { type: 'PRINT' })));
    s = run({ ...s, gauge: { ...s.gauge!, t: 0.4 / s.gauge!.speed } }, { type: 'STAPLE_HIT' });
    expect(s.docs[0].staple?.result).toBe('GOOD');
    s = run(s, { type: 'HANDOFF' });
    expect(s.settlement?.tags).toEqual([]);
    expect(s.settlement?.perfect).toBe(false);
  });
  it('빈 스테이플러는 찍히지 않고, 이미 찍은 서류는 다시 올릴 수 없음', () => {
    let s = started();
    expect(run(s, { type: 'STAPLE_HIT' }).pins).toBe(s.pins);
    s = configureFor(withActive({ kind: 'print', staple: true, copies: 2 }));
    s = perfectHit(toStapler(finishPrint(run(s, { type: 'PRINT' }))));
    const pins = s.pins;
    expect(run(s, { type: 'STAPLE_HIT' }).pins).toBe(pins);
    s = run(s, { type: 'MOVE_DOC', id: s.docs[0].order.id, to: 'counter' });
    const again = run(s, { type: 'MOVE_DOC', id: s.docs[0].order.id, to: 'stapler' });
    expect(again.docs[0].at).toBe('counter');
    expect(again.docs.length).toBe(1);
  });
  it('스테이플러는 한 묶음만', () => {
    let s = guests(2, 5);
    s = finishPrint(run(configureFor(withActive({ kind: 'print', staple: true, copies: 2 }, s)), { type: 'PRINT' }));
    s = toStapler(s);
    s = { ...s, active: { ...s.active!, kind: 'print', original: undefined, greet: 0 } };
    s = finishPrint(run(configureFor(s), { type: 'PRINT' }));
    const blocked = toStapler(s);
    expect(blocked.docs.filter((d) => d.at === 'stapler').length).toBe(1);
    expect(blocked.notice?.text).toContain('스테이플러');
  });
});

describe('작업 공간 제한', () => {
  it('배출구가 막히면 출력 완료 서류는 기계 안에서 안전하게 기다림', () => {
    let s = configureFor(withActive({ kind: 'print', staple: false }, guests(2, 5)));
    s = finishPrint(run(s, { type: 'PRINT' }));
    expect(s.docs[0].at).toBe('outlet');
    // 다른 주문을 시작하면 먼저 나온 묶음은 수령대에 자동으로 옮긴다.
    s = { ...s, active: { ...s.active!, kind: 'print', original: undefined, greet: 0 } };
    s = configureFor(s);
    expect(run(s, { type: 'PRINT' }).docs[0].at).toBe('counter');
    // 억지로 출력 중 상태를 만들어도 서류가 덮어써지거나 사라지지 않음
    const forced = { ...run({ ...s, docs: [] }, { type: 'PRINT' }), docs: s.docs };
    let w = tickFor(forced, forced.spool!.duration + 0.3);
    expect(w.ejectWaiting).toBe(true);
    expect(w.docs.length).toBe(1);
    expect(w.printing?.id).toBe(2);
    w = run(w, { type: 'MOVE_DOC', id: 1, to: 'counter' });
    w = tickFor(w, 0.1);
    expect(w.docs.map((d) => [d.order.id, d.at])).toEqual([
      [1, 'counter'],
      [2, 'outlet'],
    ]);
    expect(w.printing).toBeNull();
    expect(w.ejectWaiting).toBe(false);
  });
  it('인쇄 시작 시 설정이 고정됨', () => {
    let s = configureFor(withActive({ kind: 'print', staple: false, copies: 3 }, guests(2, 5)));
    s = run(s, { type: 'PRINT' });
    const job = s.job!;
    s = run(s, { type: 'ADJUST_COPIES', delta: 7 }, { type: 'SET_COLOR', color: 'color' });
    s = finishPrint(s);
    expect(s.docs[0].job).toEqual(job);
  });
});

describe('날짜별 해금', () => {
  it('DAY 1~3: 앞 주문을 건네야 다음 손님이 카운터로', () => {
    let s = configureFor(withActive({ kind: 'print', staple: false }, guests(2)));
    expect(s.level).toBe(1);
    s = run(s, { type: 'PRINT' });
    expect(s.active).toBeNull();
    expect(run(s, { type: 'PICK', id: 2 }).active).toBeNull();
    s = finishPrint(s);
    expect(s.active).toBeNull();
    s = run(s, { type: 'HANDOFF' });
    expect(s.active?.id).toBe(2);
  });
  it('DAY 4: 인쇄 중 다음 주문 설정 가능, 전달 전에도 인쇄 가능', () => {
    let s = configureFor(withActive({ kind: 'print', staple: false }, guests(2, 4)));
    expect(s.level).toBe(2);
    s = run(s, { type: 'PRINT' });
    expect(s.active?.id).toBe(2);
    s = { ...s, active: { ...s.active!, kind: 'print', original: undefined, greet: 0 } };
    s = configureFor(s);
    s = finishPrint(s);
    s=run(s,{type:'PRINT'});
    expect(s.docs[0].at).toBe('counter');
    s=run(s,{type:'HANDOFF',id:1});
    expect(s.printing?.id).toBe(2);
  });
  it('해금 날에는 안내가 짧게 뜸', () => {
    expect(started(defaultCareer(), 4).notice?.text).toContain('다음 주문');
    expect(started(defaultCareer(), 5).notice?.text).toContain('밀린 서류');
    expect(started(defaultCareer(), 1).notice).toBeNull();
  });
  it('DAY 1 은 흑백·단면·A4 인쇄만, DAY 3 부터 스테이플·복사', () => {
    for (let seed = 0; seed < 300; seed++) {
      const [a] = withRng(seed, (r) => generateOrder(r, 1, 1));
      expect([a.kind, a.color, a.duplex, a.paper, a.staple]).toEqual(['print', 'mono', 'simplex', 'A4', false]);
      const [b] = withRng(seed, (r) => generateOrder(r, 2, 1));
      expect(b.kind === 'print' && !b.staple).toBe(true);
    }
    const d3 = Array.from({ length: 300 }, (_, i) => withRng(i, (r) => generateOrder(r, 3, 1))[0]);
    expect(d3.some((o) => o.staple)).toBe(true);
    expect(d3.some((o) => o.kind === 'copy')).toBe(true);
  });
});

describe('인물수첩 만남 기록', () => {
  it('줄에 섰을 때가 아니라 카운터에 왔을 때 한 번만 기록', () => {
    let s = guests(3);
    const counted = Object.values(s.visits).reduce((a, b) => a + b, 0);
    expect(counted).toBe(1);
    expect(s.visits[s.active!.customer.id]).toBe(1);
    s = run(s, { type: 'PICK', id: 2 }, { type: 'PICK', id: 1 }, { type: 'PICK', id: 2 });
    expect(Object.values(s.visits).reduce((a, b) => a + b, 0)).toBe(2);
    expect(s.fx.filter((f) => f.kind === 'meet').length).toBe(2);
  });
  it('이전 날 기록을 이어받음', () => {
    const s = tickFor(run(createInitialState(), { type: 'START_DAY', day: 1, dateKey: 'x', visits: { rookie: 2 } }), 1.6);
    const who = s.active!.customer.id;
    expect(s.visits[who]).toBe(who === 'rookie' ? 3 : 1);
  });
});

describe('퇴근', () => {
  it('퇴근 뒤 오래 남은 서류는 포기하고 하루가 끝남', () => {
    let s = configureFor(withActive({ kind: 'print', staple: false }));
    s = finishPrint(run(s, { type: 'PRINT' }));
    s = { ...s, clock: DAY_LENGTH - 0.1 };
    s = tickFor(s, CLOSING_GRACE + 0.5, 0.1);
    expect(s.phase).toBe('DAY_END');
    expect(s.log.some((r) => r.walkout)).toBe(true);
  });
});

describe('출력 묶음과 복합 주문',()=>{
  it('임의 부수 추가, 파쇄 후 원래 주문 복구, 중복 정산 방지',()=>{
    let s=configureFor(withActive({kind:'print',copies:2,staple:false}));
    s=finishPrint(run(s,{type:'PRINT'}));
    s=finishPrint(run(s,{type:'ADJUST_COPIES',delta:2},{type:'PRINT'}));
    expect(s.docs[0].job.copies).toBe(5);
    const left=s.paper.A4;
    s=run(s,{type:'SHRED',id:1});
    expect(s.paper.A4).toBe(left);
    expect(s.active?.copies).toBe(2);
    expect(s.docs).toHaveLength(0);
    expect(s.stats.served).toBe(0);
    s=finishPrint(run(configureFor(s),{type:'PRINT'}));
    expect(run(s,{type:'HANDOFF'}).stats.perfect).toBe(1);
  });
  for(const kind of ['print','copy'] as const)it('스캔 후 '+kind+' 한 손님 한 번 정산',()=>{
    let s=withActive({scanFirst:true,kind,copies:2,original:'customer',staple:false});
    s=run(s,{type:'PLACE_ORIGINAL'},{type:'SET_MODE',mode:'scan'});
    s=finishPrint(run(s,{type:'PRINT'}));
    expect(s.docs).toHaveLength(0);
    expect(s.active?.scanned?.mode).toBe('scan');
    expect(s.stats.served).toBe(0);
    expect(s.glass).toBe(kind==='copy'?1:null);
    s=finishPrint(run(configureFor(s),{type:'PRINT'}));
    s=run(s,{type:'HANDOFF'});
    expect(s.stats.perfect).toBe(1);
    expect(s.log).toHaveLength(1);
  });
  it('스캔 원본은 파쇄할 수 없다',()=>{
    let s=finishPrint(run(configureFor(withActive({kind:'scan'})),{type:'PRINT'}));
    expect(run(s,{type:'SHRED',id:1}).docs).toHaveLength(1);
  });
});
