import { create } from 'zustand';
import { createInitialState, gameReducer, type GameAction, type GameState } from './gameMachine';

interface UiState {
  muted: boolean;
  helpOpen: boolean;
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
  ui: { muted: true, helpOpen: false },
  dispatch: (action) => set((st) => ({ game: gameReducer(st.game, action) })),
  setUi: (patch) => set((st) => ({ ui: { ...st.ui, ...patch } })),
}));

export const useGame = <T,>(selector: (g: GameState) => T) => useGameStore((st) => selector(st.game));
export const useDispatch = () => useGameStore((st) => st.dispatch);
