import { create } from 'zustand';
import { createInitialState, gameReducer, type GameAction, type GameState } from './gameMachine';

interface UiState {
  muted: boolean;
  volume: number;
  settingsOpen: boolean;
  helpOpen: boolean;
  /** 장비 구매 창 */
  shopOpen: boolean;
  /** 첫 출근 인트로 */
  introOpen: boolean;
  /** 사내 인물수첩 (열려 있는 동안 게임 시간 멈춤) */
  notebookOpen: boolean;
}

interface Store {
  game: GameState;
  ui: UiState;
  dispatch: (action: GameAction) => void;
  setUi: (patch: Partial<UiState>) => void;
}

function audioPrefs() {
  try {
    const prefs = JSON.parse(localStorage.getItem('gp.audio') || '{}');
    return { volume: Number.isFinite(prefs.volume) ? Math.max(0, Math.min(100, prefs.volume)) : 70, muted: prefs.muted !== false };
  } catch { return { muted: true, volume: 70 }; }
}

export const useGameStore = create<Store>((set) => ({
  game: createInitialState(),
  ui: { ...audioPrefs(), settingsOpen: false, helpOpen: false, shopOpen: false, introOpen: false, notebookOpen: false },
  dispatch: (action) => set((st) => ({ game: gameReducer(st.game, action) })),
  setUi: (patch) => set((st) => ({ ui: { ...st.ui, ...patch } })),
}));

useGameStore.subscribe(({ ui }, prev) => {
  const { volume, muted } = ui;
  if (volume !== prev.ui.volume || muted !== prev.ui.muted) {
    try { localStorage.setItem('gp.audio', JSON.stringify({ volume, muted })); } catch { /* private browsing */ }
  }
});

export const useGame = <T,>(selector: (g: GameState) => T) => useGameStore((st) => selector(st.game));
export const useDispatch = () => useGameStore((st) => st.dispatch);

// ?debug 로 열면 콘솔·자동 테스트에서 상태를 들여다볼 수 있음
if (typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('debug')) {
  (window as unknown as { __gp: typeof useGameStore }).__gp = useGameStore;
}
