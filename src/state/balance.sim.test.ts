import { tonerUsage } from '../utils/scoring';
import { it } from 'vitest';
import { createInitialState, gameReducer, type GameState } from './gameMachine';

function playDay(day: number, thinkTime: number) {
  let s: GameState = gameReducer(createInitialState(), { type: 'START_DAY', day, dateKey: '2026-12-21' });
  let waited = 0;
  for (let i = 0; i < 4000 && s.phase !== 'DAY_END'; i++) {
    if(s.fault) s=gameReducer(s,{type:'FIX',fault:s.fault});
    if(!s.pins) s=gameReducer(s,{type:'RELOAD_PINS'});
    if(s.active) {
      waited += 0.1;
      if (waited >= thinkTime && !s.spool && s.tray.length<3) {
        const o = s.active;
        for (const ch of ['c', 'm', 'y', 'k'] as const) if (s.toner[ch] < tonerUsage(o)[ch]) s = gameReducer(s, { type: 'REFILL_TONER', channel: ch });
        s = gameReducer(s, { type: 'SELECT_FORM', formId: o.formId });
        s = gameReducer(s, { type: 'SET_COLOR', color: o.color });
        s = gameReducer(s, { type: 'SET_DUPLEX', duplex: o.duplex });
        s = gameReducer(s, { type: 'SET_PAPER', paper: o.paper });
        s = gameReducer(s, { type: 'ADJUST_COPIES', delta: o.copies - s.settings.copies });
        s = gameReducer(s, { type: 'PRINT' });
        waited = 0;
      }
    }
    if (s.phase === 'STAPLING' && s.staple && s.staple.t > 0.45 / s.staple.speed) s = gameReducer(s, { type: 'STAPLE_HIT' });
    s = gameReducer(s, { type: 'TICK', dt: 0.1 });
  }
  return s.dayResult!;
}

it.skipIf(!import.meta.env.SIM)('balance', () => {
  for (const day of [1, 2, 3, 5]) for (const think of [3, 6, 10]) {
    const r = playDay(day, think);
    console.log(`day${day} think${think}s net=${r.net} target=${r.target} served=${r.stats.served} walk=${r.stats.walkouts} costs=${r.costs}`);
  }
});
