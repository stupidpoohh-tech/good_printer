import { it } from 'vitest';
import { createInitialState, gameReducer, type GameState } from './gameMachine';
import { lackingToner, tonerUsage } from '../utils/scoring';

function playDay(day: number, thinkTime: number) {
  let s: GameState = gameReducer(createInitialState(), { type: 'START_DAY', day, dateKey: '2026-12-21' });
  let waited = 0;
  for (let i = 0; i < 5000 && s.phase !== 'DAY_END'; i++) {
    if (s.fault === 'jam') s = gameReducer(s, { type: 'FIX', fault: 'jam' });
    if (s.fault === 'paper' && s.job) {
      const paper = s.job.paper;
      if (!s.paperStock[paper]) s = gameReducer(s, { type: 'ORDER_PAPER', paper });
      s = gameReducer(s, { type: 'REFILL_PAPER', paper });
    }
    if (!s.pins) s = gameReducer(s, { type: 'RELOAD_PINS' });
    // 배출구 → (필요하면) 스테이플러 → 손님
    const out = s.docs.find((d) => d.at === 'outlet');
    if (out && out.order.staple && !s.docs.some((d) => d.at === 'stapler')) s = gameReducer(s, { type: 'MOVE_DOC', id: out.order.id, to: 'stapler' });
    const done = s.docs.find((d) => !d.order.staple || d.staple);
    if (done) s = gameReducer(s, { type: 'HANDOFF', id: done.order.id });
    if (s.active && s.active.greet > 0) s = gameReducer(s, { type: 'SKIP_GREET' });
    if (s.active) {
      waited += 0.1;
      if (waited >= thinkTime && !s.spool && !s.docs.some((d) => d.at === 'outlet')) {
        const o = s.active;
        if (o.kind === 'print') s = gameReducer(s, { type: 'SELECT_FORM', formId: o.formId });
        else {
          s = gameReducer(s, { type: 'SET_MODE', mode: o.kind });
          if (s.glass !== null && s.glass !== o.id) s = gameReducer(gameReducer(s, { type: 'LIFT' }), { type: 'PLACE' });
          s = gameReducer(gameReducer(s, { type: 'RECEIVE' }), { type: 'PLACE' });
        }
        for (const [k, v] of [['SET_COLOR', { color: o.color }], ['SET_DUPLEX', { duplex: o.duplex }], ['SET_PAPER', { paper: o.paper }]] as const)
          s = gameReducer(s, { type: k, ...v } as never);
        s = gameReducer(s, { type: 'ADJUST_COPIES', delta: o.copies - s.settings.copies });
        for (const ch of lackingToner(s.toner, tonerUsage(s.settings))) {
          if (!s.tonerStock[ch]) s = gameReducer(s, { type: 'ORDER_TONER', channel: ch });
          s = gameReducer(s, { type: 'REPLACE_TONER', channel: ch });
        }
        if (s.paper[o.paper] < o.copies * 2) {
          if (!s.paperStock[o.paper]) s = gameReducer(s, { type: 'ORDER_PAPER', paper: o.paper });
          s = gameReducer(s, { type: 'REFILL_PAPER', paper: o.paper });
        }
        s = gameReducer(s, { type: 'PRINT' });
        if (s.spool) waited = 0;
      }
    }
    if (s.gauge && s.gauge.t > 0.45 / s.gauge.speed) s = gameReducer(s, { type: 'STAPLE_HIT' });
    s = gameReducer(s, { type: 'TICK', dt: 0.1 });
  }
  return s.dayResult!;
}

it.skipIf(!import.meta.env.VITE_SIM)('balance', () => {
  for (const day of [1, 2, 3, 4, 5, 6]) for (const think of [3, 6, 10]) {
    const r = playDay(day, think);
    console.log(`day${day} think${think}s net=${r.net} served=${r.stats.served} walk=${r.stats.walkouts} perfect=${r.stats.perfect} costs=${r.costs}`);
  }
});
