import { useEffect, useRef } from 'react';
import { useGameStore } from './store';
import { FORMS } from '../data/forms';
import { sound } from '../utils/sound';
import { recordMeet, startNotebookDay, useNotebook } from '../utils/notebook';

/** requestAnimationFrame 기반 고정 루프 → TICK 디스패치 */
export function useGameLoop() {
  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    const loop = (now: number) => {
      const dt = (now - last) / 1000;
      last = now;
      const store = useGameStore.getState();
      if (!store.ui.settingsOpen && !store.ui.helpOpen && !store.ui.notebookOpen) store.dispatch({ type: 'TICK', dt });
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
  const volume = useGameStore(s => s.ui.volume);
  useEffect(() => sound.setVolume(volume), [volume]);
  useEffect(() => {
    sound.setMuted(muted);
  }, [muted]);
  useEffect(
    () =>
      useGameStore.subscribe((st) => {
        for (const e of st.game.fx) {
          if (e.id > lastId.current) {
            lastId.current = e.id;
            // 만남 소리는 처음 만났거나 새 기록이 열렸을 때만 (useNotebookSync)
            if (e.kind !== 'meet') sound.play(e.kind);
          }
        }
      }),
    [],
  );
}

/** 손님이 카운터에 온 순간을 인물수첩에 기록 (이벤트 id 로 중복 방지) */
export function useNotebookSync() {
  useEffect(() => {
    return useGameStore.subscribe((st, prev) => {
      const g = st.game;
      const before = prev.game.phase;
      if ((before === 'TITLE' || before === 'DAY_END') && g.phase !== 'TITLE' && g.phase !== 'DAY_END') startNotebookDay(g.day);
      for (const e of g.fx) {
        if (e.kind !== 'meet' || !e.who || e.id <= useNotebook.getState().seenFx) continue;
        recordMeet(e.id, e.who, e.what, g.day);
        const news = useNotebook.getState().lastMeet;
        if (news && (news.first || news.unlocked)) sound.play('meet');
      }
    });
  }, []);
}

/** 단축키 */
export function useKeyboard() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (useGameStore.getState().ui.settingsOpen) return;
      if (e.target instanceof HTMLInputElement) return;
      const { dispatch, game, ui, setUi } = useGameStore.getState();
      if (ui.shopOpen || ui.introOpen || ui.notebookOpen) {
        if (ui.notebookOpen && e.key === 'Escape') setUi({ notebookOpen: false });
        return;
      }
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
        if (e.repeat) return;
        // 스테이플러 위 서류를 찍음 (심이 없으면 보충)
        const onStapler = game.docs.find((d) => d.at === 'stapler');
        if (onStapler && !game.pins) dispatch({ type: 'RELOAD_PINS' });
        else if (onStapler && game.gauge) dispatch({ type: 'STAPLE_HIT' });
        return;
      }
      if (k === 'Enter') {
        e.preventDefault();
        if (!e.repeat) dispatch(game.fault==='jam'?{type:'FIX',fault:'jam'}:{type:'PRINT'});
        return;
      }
      if (k === 'g' || k === 'G' || k === 'ㅎ') {
        // 원본 받기 → 스캐너에 올리기 → 완성품 건네기 순으로 지금 할 수 있는 일
        if (game.held !== null) dispatch({ type: 'PLACE' });
        else if (game.active?.original === 'customer') dispatch({ type: 'PLACE_ORIGINAL' });
        else if (game.docs.length) dispatch({ type: 'HANDOFF' });
        return;
      }
      if (k === 'n' || k === 'N' || k === 'ㅜ') {
        setUi({ notebookOpen: true });
        return;
      }
      if (k === 's' || k === 'S' || k === 'ㄴ' || k === 'd' || k === 'D' || k === 'ㅇ') {
        // S: 배출구 서류 → 스테이플러 / D: 배출구·스테이플러 서류 → 카운터
        const toStapler = k === 's' || k === 'S' || k === 'ㄴ';
        const doc = game.docs.find((d) => d.at === 'outlet') ?? (toStapler ? undefined : game.docs.find((d) => d.at === 'stapler'));
        if (toStapler && game.day===1) return;
        if (doc) dispatch({ type: 'MOVE_DOC', id: doc.order.id, to: toStapler ? 'stapler' : 'counter' });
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
        case 't': case 'T': case 'ㅅ': dispatch({ type: 'CYCLE_MODE' }); break;
        case 'f': case 'F': case 'ㄹ': dispatch({ type: 'REFILL_PAPER', paper: game.settings.paper }); break;
        case '+': case '=': case 'ArrowRight': case 'ArrowUp': e.preventDefault(); dispatch({ type: 'ADJUST_COPIES', delta: e.shiftKey ? 5 : 1 }); break;
        case '-': case '_': case 'ArrowLeft': case 'ArrowDown': e.preventDefault(); dispatch({ type: 'ADJUST_COPIES', delta: e.shiftKey ? -5 : -1 }); break;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}
