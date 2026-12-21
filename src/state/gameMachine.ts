import type { Order, PrintSettings, SettlementResult, StapleJudge, StapleOutcome, Toner, TonerChannel, FormId, ColorMode, DuplexMode, Paper } from '../types';
import { generateOrder } from '../data/orders';
import { getForm } from '../data/forms';
import { hashString, withRng } from '../utils/rng';
import {
  dayTarget,
  evaluateOrder,
  gaugePosition,
  gaugeSpeed,
  judgeStaple,
  lackingToner,
  pagesOf,
  STAPLE_MAX_MISSES,
  TONER_REFILL_COST,
  tonerUsage,
  walkoutResult,
} from '../utils/scoring';

// ── 상수 ───────────────────────────────────────────────────────
export const DAY_LENGTH = 150; // 영업시간 09:00~18:00 을 실시간 150초로 압축
export const SETTLEMENT_DURATION = 1.5;
/** 출력 결과 카드 표시 시간(게임 시간 기준, 설정을 바꾸면 즉시 내려감) */
export const RESULT_SHOW_SECONDS = 3;
export const MAX_QUEUE = 4;
export const QUEUE_PATIENCE_RATE = 0.5; // 줄 선 손님은 절반 속도로 인내심 감소
export const MAX_COPIES = 20;

export const DEFAULT_SETTINGS: PrintSettings = {
  formId: null,
  color: 'mono',
  duplex: 'simplex',
  paper: 'A4',
  copies: 1,
};

export type Phase = 'TITLE' | 'ORDER_ACTIVE' | 'CONFIGURING' | 'SPOOLING' | 'STAPLING' | 'SETTLEMENT' | 'DAY_END';

export const PLAY_PHASES: Phase[] = ['ORDER_ACTIVE', 'CONFIGURING', 'SPOOLING', 'STAPLING', 'SETTLEMENT'];

export type FxKind =
  | 'click'
  | 'deny'
  | 'arrive'
  | 'print'
  | 'eject'
  | 'staple_perfect'
  | 'staple_good'
  | 'staple_miss'
  | 'coin'
  | 'error'
  | 'walkout'
  | 'refill'
  | 'dayend';

export interface FxEvent {
  id: number;
  kind: FxKind;
}

export interface SpoolState {
  elapsed: number;
  duration: number;
  pages: number;
}

export interface StapleState {
  t: number;
  speed: number;
  misses: number;
  lastJudge: StapleJudge | null;
}

export interface DayStats {
  served: number;
  perfect: number;
  errors: number;
  walkouts: number;
  perfectStaples: number;
}

export interface DayResult {
  day: number;
  dateKey: string;
  revenue: number;
  tips: number;
  costs: number;
  net: number;
  target: number;
  passed: boolean;
  stats: DayStats;
}

/** 출력이 끝난 뒤 결과 카드에 보여줄 결과 (주문 vs 실제 출력) */
export interface ResultView {
  order: Order;
  /** 손님 이탈이면 null */
  job: PrintSettings | null;
  result: SettlementResult;
}

export interface GameState {
  phase: Phase;
  paused: boolean;
  day: number;
  dateKey: string;
  rngSeed: number;
  clock: number;
  dayLength: number;
  closed: boolean;
  target: number;
  revenue: number;
  tips: number;
  costs: number;
  queue: Order[];
  active: Order | null;
  nextArrivalIn: number;
  orderCounter: number;
  settings: PrintSettings;
  /** 인쇄 시작 시점의 설정 스냅샷 (정산 기준) */
  job: PrintSettings | null;
  toner: Toner;
  spool: SpoolState | null;
  staple: StapleState | null;
  settlement: SettlementResult | null;
  settlementTimer: number;
  resultView: ResultView | null;
  /** resultView 가 생긴 시점의 clock */
  resultShownAt: number;
  stats: DayStats;
  log: SettlementResult[];
  dayResult: DayResult | null;
  notice: { text: string; ttl: number } | null;
  fx: FxEvent[];
  fxCounter: number;
}

export type GameAction =
  | { type: 'START_DAY'; day: number; dateKey: string }
  | { type: 'TICK'; dt: number }
  | { type: 'SELECT_FORM'; formId: FormId }
  | { type: 'SET_COLOR'; color: ColorMode }
  | { type: 'SET_DUPLEX'; duplex: DuplexMode }
  | { type: 'SET_PAPER'; paper: Paper }
  | { type: 'TOGGLE_COLOR' }
  | { type: 'TOGGLE_DUPLEX' }
  | { type: 'CYCLE_PAPER' }
  | { type: 'ADJUST_COPIES'; delta: number }
  | { type: 'RESET_SETTINGS' }
  | { type: 'PRINT' }
  | { type: 'STAPLE_HIT' }
  | { type: 'REFILL_TONER'; channel: TonerChannel }
  | { type: 'TOGGLE_PAUSE' }
  | { type: 'SET_PAUSED'; paused: boolean }
  | { type: 'QUIT_TO_TITLE' };

const emptyStats = (): DayStats => ({ served: 0, perfect: 0, errors: 0, walkouts: 0, perfectStaples: 0 });

export function createInitialState(): GameState {
  return {
    phase: 'TITLE',
    paused: false,
    day: 1,
    dateKey: '',
    rngSeed: 1,
    clock: 0,
    dayLength: DAY_LENGTH,
    closed: false,
    target: dayTarget(1),
    revenue: 0,
    tips: 0,
    costs: 0,
    queue: [],
    active: null,
    nextArrivalIn: 1,
    orderCounter: 0,
    settings: { ...DEFAULT_SETTINGS },
    job: null,
    toner: { c: 72, m: 58, y: 84, k: 64 },
    spool: null,
    staple: null,
    settlement: null,
    settlementTimer: 0,
    resultView: null,
    resultShownAt: 0,
    stats: emptyStats(),
    log: [],
    dayResult: null,
    notice: null,
    fx: [],
    fxCounter: 0,
  };
}

// ── 헬퍼 ───────────────────────────────────────────────────────
function pushFx(s: GameState, ...kinds: FxKind[]): GameState {
  let counter = s.fxCounter;
  const added = kinds.map((kind) => ({ id: ++counter, kind }));
  return { ...s, fx: [...s.fx, ...added].slice(-24), fxCounter: counter };
}

function notice(s: GameState, text: string): GameState {
  return { ...s, notice: { text, ttl: 1.8 } };
}

export function isPlaying(s: GameState): boolean {
  return PLAY_PHASES.includes(s.phase);
}

function arrivalInterval(rng: () => number, day: number): number {
  const base = 7 + rng() * 5;
  return Math.max(4.5, base - (day - 1) * 0.45);
}

function promoteFromQueue(s: GameState): GameState {
  if (s.active || s.queue.length === 0) return s;
  const [next, ...rest] = s.queue;
  const touched = JSON.stringify(s.settings) !== JSON.stringify(DEFAULT_SETTINGS);
  return { ...s, active: next, queue: rest, phase: touched ? 'CONFIGURING' : 'ORDER_ACTIVE' };
}

function settle(s: GameState, staple: StapleOutcome | null): GameState {
  if (!s.active || !s.job) return s;
  const result = evaluateOrder(s.active, s.job, staple, s.active.patience / s.active.patienceMax);
  const stats: DayStats = {
    ...s.stats,
    served: s.stats.served + 1,
    perfect: s.stats.perfect + (result.perfect ? 1 : 0),
    errors: s.stats.errors + (result.tags.length > 0 ? 1 : 0),
    perfectStaples: s.stats.perfectStaples + (staple?.result === 'PERFECT' ? 1 : 0),
  };
  const next: GameState = {
    ...s,
    phase: 'SETTLEMENT',
    revenue: s.revenue + result.revenue,
    tips: s.tips + result.tip,
    costs: s.costs + result.cost,
    stats,
    settlement: result,
    settlementTimer: SETTLEMENT_DURATION,
    resultView: { order: s.active, job: s.job, result },
    resultShownAt: s.clock,
    log: [...s.log, result],
    spool: null,
    staple: null,
  };
  return pushFx(next, result.tags.length > 0 ? 'error' : 'coin');
}

function walkout(s: GameState): GameState {
  if (!s.active) return s;
  const result = walkoutResult(s.active);
  const next: GameState = {
    ...s,
    phase: 'SETTLEMENT',
    settlement: result,
    settlementTimer: SETTLEMENT_DURATION,
    resultView: { order: s.active, job: null, result },
    resultShownAt: s.clock,
    log: [...s.log, result],
    stats: { ...s.stats, walkouts: s.stats.walkouts + 1 },
  };
  return pushFx(next, 'walkout');
}

function finishDay(s: GameState): GameState {
  const net = s.revenue + s.tips - s.costs;
  const dayResult: DayResult = {
    day: s.day,
    dateKey: s.dateKey,
    revenue: s.revenue,
    tips: s.tips,
    costs: s.costs,
    net,
    target: s.target,
    passed: net >= s.target,
    stats: s.stats,
  };
  return pushFx({ ...s, phase: 'DAY_END', dayResult, paused: false, active: null, queue: [] }, 'dayend');
}

function updateSettings(s: GameState, patch: Partial<PrintSettings>): GameState {
  if (!isPlaying(s)) return s;
  const settings = { ...s.settings, ...patch };
  settings.copies = Math.max(1, Math.min(MAX_COPIES, settings.copies));
  const phase = s.phase === 'ORDER_ACTIVE' && s.active ? 'CONFIGURING' : s.phase;
  // 정산 표시가 끝난 뒤 다음 주문 설정을 시작하면 직전 결과를 내림
  const resultView = s.phase === 'ORDER_ACTIVE' || s.phase === 'CONFIGURING' ? null : s.resultView;
  return pushFx({ ...s, settings, phase, resultView }, 'click');
}

// ── TICK ───────────────────────────────────────────────────────
function tick(state: GameState, rawDt: number): GameState {
  if (!isPlaying(state) || state.paused) return state;
  const dt = Math.max(0, Math.min(0.1, rawDt));
  let s: GameState = { ...state, clock: state.clock + dt };

  if (s.notice) {
    const ttl = s.notice.ttl - dt;
    s = { ...s, notice: ttl > 0 ? { ...s.notice, ttl } : null };
  }

  // 영업 종료: 신규 손님 중단, 줄 선 손님은 귀가
  if (!s.closed && s.clock >= s.dayLength) {
    s = notice({ ...s, closed: true, queue: [] }, '영업 종료! 마지막 손님만 응대하세요');
  }

  // 손님 도착
  if (!s.closed) {
    let nextArrivalIn = s.nextArrivalIn - dt;
    if (nextArrivalIn <= 0) {
      const [{ order, interval }, seed] = withRng(s.rngSeed, (rng) => ({
        order: generateOrder(rng, s.day, s.orderCounter + 1),
        interval: arrivalInterval(rng, s.day),
      }));
      nextArrivalIn = interval;
      s = { ...s, rngSeed: seed, orderCounter: s.orderCounter + 1 };
      if (s.queue.length < MAX_QUEUE) {
        s = pushFx({ ...s, queue: [...s.queue, order] }, 'arrive');
      }
    }
    s = { ...s, nextArrivalIn };
  }

  // 줄 선 손님 인내심
  if (s.queue.length) {
    const queue = s.queue.map((o) => ({ ...o, patience: o.patience - dt * QUEUE_PATIENCE_RATE }));
    const left = queue.filter((o) => o.patience <= 0).length;
    s = { ...s, queue: queue.filter((o) => o.patience > 0) };
    if (left > 0) s = pushFx({ ...s, stats: { ...s.stats, walkouts: s.stats.walkouts + left } }, 'walkout');
  }

  switch (s.phase) {
    case 'ORDER_ACTIVE':
    case 'CONFIGURING': {
      if (!s.active) {
        s = promoteFromQueue(s);
        if (!s.active && s.closed) return finishDay(s);
        return s;
      }
      const patience = s.active.patience - dt;
      s = { ...s, active: { ...s.active, patience } };
      if (patience <= 0) s = walkout(s);
      return s;
    }
    case 'SPOOLING': {
      if (!s.spool || !s.active) return s;
      const elapsed = s.spool.elapsed + dt;
      if (elapsed < s.spool.duration) return { ...s, spool: { ...s.spool, elapsed } };
      if (s.active.staple) {
        return pushFx(
          { ...s, phase: 'STAPLING', spool: null, staple: { t: 0, speed: gaugeSpeed(s.day), misses: 0, lastJudge: null } },
          'eject',
        );
      }
      return settle(pushFx({ ...s, spool: null }, 'eject'), null);
    }
    case 'STAPLING': {
      if (!s.staple) return s;
      return { ...s, staple: { ...s.staple, t: s.staple.t + dt } };
    }
    case 'SETTLEMENT': {
      const settlementTimer = s.settlementTimer - dt;
      if (settlementTimer > 0) return { ...s, settlementTimer };
      s = { ...s, settlementTimer: 0, active: null, job: null, phase: 'ORDER_ACTIVE' };
      s = promoteFromQueue(s);
      if (!s.active && s.closed) return finishDay(s);
      return s;
    }
    default:
      return s;
  }
}

// ── 리듀서 ─────────────────────────────────────────────────────
export function gameReducer(state: GameState, action: GameAction): GameState {
  switch (action.type) {
    case 'START_DAY': {
      const base = createInitialState();
      return {
        ...base,
        phase: 'ORDER_ACTIVE',
        day: action.day,
        dateKey: action.dateKey,
        rngSeed: hashString(`${action.dateKey}:${action.day}`),
        target: dayTarget(action.day),
        toner: state.phase === 'TITLE' ? base.toner : state.toner,
        fxCounter: state.fxCounter,
      };
    }
    case 'TICK':
      return tick(state, action.dt);

    case 'SELECT_FORM':
      return updateSettings(state, { formId: action.formId });
    case 'SET_COLOR':
      return updateSettings(state, { color: action.color });
    case 'SET_DUPLEX':
      return updateSettings(state, { duplex: action.duplex });
    case 'SET_PAPER':
      return updateSettings(state, { paper: action.paper });
    case 'TOGGLE_COLOR':
      return updateSettings(state, { color: state.settings.color === 'mono' ? 'color' : 'mono' });
    case 'TOGGLE_DUPLEX':
      return updateSettings(state, { duplex: state.settings.duplex === 'simplex' ? 'duplex' : 'simplex' });
    case 'CYCLE_PAPER': {
      const order: Paper[] = ['A4', 'A3', 'special'];
      const i = order.indexOf(state.settings.paper);
      return updateSettings(state, { paper: order[(i + 1) % order.length] });
    }
    case 'ADJUST_COPIES':
      return updateSettings(state, { copies: state.settings.copies + action.delta });
    case 'RESET_SETTINGS':
      return updateSettings(state, { ...DEFAULT_SETTINGS });

    case 'PRINT': {
      if (state.paused || !isPlaying(state)) return state;
      if (state.phase !== 'ORDER_ACTIVE' && state.phase !== 'CONFIGURING') {
        return pushFx(notice(state, state.phase === 'SPOOLING' ? '이미 인쇄 중입니다' : '지금은 인쇄할 수 없어요'), 'deny');
      }
      if (!state.active) return pushFx(notice(state, '대기 중인 주문이 없습니다'), 'deny');
      if (!state.settings.formId) return pushFx(notice(state, '서식을 먼저 선택하세요'), 'deny');
      const usage = tonerUsage(state.settings);
      const lacking = lackingToner(state.toner, usage);
      if (lacking.length) {
        return pushFx(notice(state, `토너 부족: ${lacking.map((c) => c.toUpperCase()).join('·')} 교체 필요`), 'deny');
      }
      const pages = pagesOf(state.settings);
      const toner: Toner = {
        c: state.toner.c - usage.c,
        m: state.toner.m - usage.m,
        y: state.toner.y - usage.y,
        k: state.toner.k - usage.k,
      };
      return pushFx(
        {
          ...state,
          phase: 'SPOOLING',
          job: { ...state.settings },
          resultView: null,
          // 기본값 복귀: 스풀링 동안 다음 손님 설정을 미리 준비할 수 있음(병렬)
          settings: { ...DEFAULT_SETTINGS },
          toner,
          spool: { elapsed: 0, duration: Math.min(1.0, 0.6 + pages * 0.04), pages },
        },
        'print',
      );
    }

    case 'STAPLE_HIT': {
      if (state.phase !== 'STAPLING' || !state.staple || state.paused) return state;
      const judge = judgeStaple(gaugePosition(state.staple.t, state.staple.speed));
      if (judge === 'MISS') {
        const misses = state.staple.misses + 1;
        let s = pushFx({ ...state, staple: { ...state.staple, misses, lastJudge: 'MISS' } }, 'staple_miss');
        if (misses >= STAPLE_MAX_MISSES) return settle(s, { result: 'FAIL', misses });
        s = notice(s, misses === 1 ? '빗나감! 1회 재시도 가능' : `빗나감 ×${misses} (감점 누적)`);
        return s;
      }
      const s = pushFx({ ...state, staple: { ...state.staple, lastJudge: judge } }, judge === 'PERFECT' ? 'staple_perfect' : 'staple_good');
      return settle(s, { result: judge, misses: state.staple.misses });
    }

    case 'REFILL_TONER': {
      if (!isPlaying(state)) return state;
      if (state.toner[action.channel] >= 99.5) return state;
      return pushFx(
        notice(
          { ...state, toner: { ...state.toner, [action.channel]: 100 }, costs: state.costs + TONER_REFILL_COST },
          `${action.channel.toUpperCase()} 토너 교체 (-₩${TONER_REFILL_COST.toLocaleString('ko-KR')})`,
        ),
        'refill',
      );
    }

    case 'TOGGLE_PAUSE':
      if (!isPlaying(state)) return state;
      return { ...state, paused: !state.paused };
    case 'SET_PAUSED':
      if (!isPlaying(state)) return state;
      return { ...state, paused: action.paused };

    case 'QUIT_TO_TITLE':
      return { ...createInitialState(), fxCounter: state.fxCounter };

    default:
      return state;
  }
}

export function formatClock(clock: number, dayLength: number): string {
  const minutes = 9 * 60 + Math.min(1, clock / dayLength) * 9 * 60;
  const h = Math.floor(minutes / 60);
  const m = Math.floor(minutes % 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export const formName = (id: FormId | null) => (id ? getForm(id).name : '미선택');
