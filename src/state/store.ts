import { create } from 'zustand';
import { createInitialState, gameReducer, type GameAction, type GameState } from './gameMachine';

interface UiState {
  muted: boolean;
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

export const useGameStore = create<Store>((set) => ({
  game: createInitialState(),
  // 사운드는 항상 음소거 상태로 시작합니다.
  ui: { muted: true, helpOpen: false, shopOpen: false, introOpen: false, notebookOpen: false },
  dispatch: (action) => set((st) => ({ game: gameReducer(st.game, action) })),
  setUi: (patch) => set((st) => ({ ui: { ...st.ui, ...patch } })),
}));

export const useGame = <T,>(selector: (g: GameState) => T) => useGameStore((st) => selector(st.game));
export const useDispatch = () => useGameStore((st) => st.dispatch);

// ?debug 로 열면 콘솔·자동 테스트에서 상태를 들여다볼 수 있음
if (typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('debug')) {
  (window as unknown as { __gp: typeof useGameStore }).__gp = useGameStore;
}
