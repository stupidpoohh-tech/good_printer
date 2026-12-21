import { useEffect, useRef, useState } from 'react';
import { useGameStore } from './store';
import { FORMS } from '../data/forms';
import { sound } from '../utils/sound';

export const STAGE_W = 1280;
export const STAGE_H = 720;

/** requestAnimationFrame 기반 고정 루프 → TICK 디스패치 */
export function useGameLoop() {
  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    const loop = (now: number) => {
      const dt = (now - last) / 1000;
      last = now;
      useGameStore.getState().dispatch({ type: 'TICK', dt });
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    const onVis = () => {
      if (document.hidden) useGameStore.getState().dispatch({ type: 'SET_PAUSED', paused: true });
      last = performance.now();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, []);
}

/** 효과음 이벤트 큐 소비 */
export function useFxSounds() {
  const lastId = useRef(0);
  const muted = useGameStore((s) => s.ui.muted);
  useEffect(() => {
    sound.setMuted(muted);
  }, [muted]);
  useEffect(
    () =>
      useGameStore.subscribe((st) => {
        for (const e of st.game.fx) {
          if (e.id > lastId.current) {
            lastId.current = e.id;
            sound.play(e.kind);
          }
        }
      }),
    [],
  );
}

/** 단축키 */
export function useKeyboard() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement) return;
      const { dispatch, game, ui, setUi } = useGameStore.getState();
      const k = e.key;

      if (k === '?' || (k === '/' && e.shiftKey) || k === 'F1') {
        e.preventDefault();
        setUi({ helpOpen: !ui.helpOpen });
        return;
      }
      if (k === 'Escape') {
        if (ui.helpOpen) setUi({ helpOpen: false });
        else dispatch({ type: 'TOGGLE_PAUSE' });
        return;
      }
      if (k === 'm' || k === 'M' || k === 'ㅡ') {
        setUi({ muted: !ui.muted });
        return;
      }
      if (k === 'p' || k === 'P' || k === 'ㅔ') {
        dispatch({ type: 'TOGGLE_PAUSE' });
        return;
      }
      if (game.paused || ui.helpOpen) return;

      if (k === ' ') {
        e.preventDefault();
        if (game.phase === 'STAPLING') dispatch({ type: 'STAPLE_HIT' });
        return;
      }
      if (k === 'Enter') {
        e.preventDefault();
        dispatch({ type: 'PRINT' });
        return;
      }
      const n = Number.parseInt(k, 10);
      if (n >= 1 && n <= FORMS.length) {
        dispatch({ type: 'SELECT_FORM', formId: FORMS[n - 1].id });
        return;
      }
      switch (k) {
        case 'q': case 'Q': case 'ㅂ': dispatch({ type: 'TOGGLE_COLOR' }); break;
        case 'w': case 'W': case 'ㅈ': dispatch({ type: 'TOGGLE_DUPLEX' }); break;
        case 'e': case 'E': case 'ㄷ': dispatch({ type: 'CYCLE_PAPER' }); break;
        case 'r': case 'R': case 'ㄱ': dispatch({ type: 'RESET_SETTINGS' }); break;
        case '+': case '=': case 'ArrowRight': case 'ArrowUp': e.preventDefault(); dispatch({ type: 'ADJUST_COPIES', delta: 1 }); break;
        case '-': case '_': case 'ArrowLeft': case 'ArrowDown': e.preventDefault(); dispatch({ type: 'ADJUST_COPIES', delta: -1 }); break;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}

/** 1280×720 스테이지를 창 크기에 맞춰 16:9로 축소/확대 */
export function useStageScale(): number {
  const calc = () => Math.min(window.innerWidth / STAGE_W, window.innerHeight / STAGE_H);
  const [scale, setScale] = useState(calc);
  useEffect(() => {
    const onResize = () => setScale(calc());
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  return scale;
}
