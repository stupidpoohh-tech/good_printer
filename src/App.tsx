import { useEffect, useState } from 'react';
import { useGame, useGameStore } from './state/store';
import { useFxSounds, useGameLoop, useKeyboard, useNotebookSync } from './state/hooks';
import { LayoutContext, useStageLayout } from './state/layout';
import { ART, PETS, PrintShop } from './components/PrintShop';
import { Intro, Workshop } from './components/Office';
import { careerOf } from './state/gameMachine';
import { introSeen, loadCareer, saveCareer } from './utils/career';
import './shop.css';
import './room.css';
import './feel.css';
import { Settings } from './components/Settings';
import { DayEndModal, useDayEndActions } from './components/SettlementModal';
import { getBestByDay, getUnlockedDay } from './utils/api';
import { todayKey } from './utils/rng';
import { formatWon } from './utils/scoring';
import { visitCounts } from './utils/notebook';
import { MeetToast, NotebookModal } from './components/Notebook';

const SHORTCUTS: [string, string][] = [
  ['1 ~ 8', '서식 선택'],
  ['T', '인쇄 / 복사 / 스캔'],
  ['Q', '흑백 / 컬러'],
  ['W', '단면 / 양면'],
  ['E', '용지 A4 → A3 → 특수'],
  ['− / + (Shift ±5)', '부수 조정'],
  ['R', '설정 기본값'],
  ['Enter', '인쇄 시작'],
  ['Space', '스테이플 찍기'],
  ['S', '배출구 서류 → 스테이플러'],
  ['D', '서류 → 카운터'],
  ['N', '사내 인물수첩'],
  ['G', '원본 올리기 · 건네주기'],
  ['F', '급지대 채우기'],
  ['P / Esc', '일시정지'],
  ['M', '음소거'],
  ['?', '도움말'],
];

function HelpModal() {
  const open = useGameStore((s) => s.ui.helpOpen);
  const setUi = useGameStore((s) => s.setUi);
  if (!open) return null;
  return (
    <div className="absolute inset-0 z-50 flex items-center justify-center bg-night/50" onClick={() => setUi({ helpOpen: false })}>
      <div className="anim-pop panel help-card w-[560px] p-6" onClick={(e) => e.stopPropagation()}>
        <h2 className="text-[22px] font-black">게임 방법</h2>
        <div className="mt-3 grid grid-cols-2 gap-x-6 gap-y-[6px]">
          {SHORTCUTS.map(([k, v]) => (
            <div key={k} className="flex items-center justify-between text-[14px]">
              <span className="kbd text-[12px]">{k}</span>
              <span className="font-bold">{v}</span>
            </div>
          ))}
        </div>
        <ul className="mt-4 list-disc space-y-1 pl-5 text-[13px] text-ink-soft">
          <li>가운데 손님이 주문하고 오른쪽에서 기다려요. 말풍선을 누르면 바로 넘어갑니다. 주문서나 동물을 누르면 순서를 바꿀 수 있어요.</li>
          <li>복사·스캔은 손님이 내민 원본을 끌어서 복합기 위 스캐너에 놓은 뒤, 작업 종류를 맞추고 시작하세요.</li>
          <li>출력물은 모두 배출구로 나와요. 찍어야 하는 서류는 스테이플러로 끌어 놓고 바늘이 가운데 올 때 누르고, 아니면 바로 같은 번호 손님에게 끌어 주세요. 찍을지 말지는 주문서를 보고 직접 판단해요.</li>
          <li>배출구에는 한 묶음만 놓여요. 배출구가 차 있으면 다음 인쇄를 시작할 수 없어요. 카운터 수령 자리는 최대 세 곳이에요.</li>
          <li>토너·용지는 인턴 옆 선반의 「+ 주문」 또는 CMYK를 누르면 주문할 수 있어요. 배송은 왼쪽 선반으로 옵니다. 토너 상자는 같은 색 칸으로, 용지 묶음은 같은 급지대로 끌어다 넣으세요.</li>
          <li>제안서는 대량으로 주문이 들어와요. +5로 다섯 부씩 더하거나 +/−를 꾹 눌러 조절하세요. 번 돈으로 퇴근 후 장비를 살 수 있어요.</li>
        </ul>
        <button className="btn mt-5 h-10 w-full" onClick={() => setUi({ helpOpen: false })}>
          닫기
        </button>
      </div>
    </div>
  );
}

function PauseOverlay() {
  const paused = useGame((g) => g.paused);
  const dispatch = useGameStore((s) => s.dispatch);
  const setUi = useGameStore((s) => s.setUi);
  if (!paused) return null;
  return (
    <div className="absolute inset-0 z-30 flex items-center justify-center bg-night/45">
      <div className="anim-pop panel flex w-[320px] flex-col items-center gap-3 p-6">
        <div className="text-[26px] font-black">일시정지</div>
        <button className="btn btn-primary h-11 w-full" onClick={() => dispatch({ type: 'TOGGLE_PAUSE' })}>
          계속하기
        </button>
        <button className="btn h-10 w-full" onClick={() => setUi({ notebookOpen: true })}>
          사내 인물수첩
        </button>
        <button className="btn h-10 w-full" onClick={() => setUi({ settingsOpen: true })}>설정</button>
        <button className="btn h-10 w-full" onClick={() => dispatch({ type: 'QUIT_TO_TITLE' })}>
          타이틀로
        </button>
      </div>
    </div>
  );
}

function TitleScreen({ ready }: { ready: boolean }) {
  const dispatch = useGameStore((s) => s.dispatch);
  const setUi = useGameStore((s) => s.setUi);
  const ui = useGameStore((s) => s.ui);
  const [firstVisit, setFirstVisit] = useState(() => !introSeen());
  useEffect(() => {
    if (firstVisit) setUi({ introOpen: true });
  }, [firstVisit, setUi]);
  const [unlocked] = useState(getUnlockedDay);
  const [best] = useState(getBestByDay);
  const [day, setDay] = useState(unlocked);
  const [wallet, setWallet] = useState(() => loadCareer().wallet);
  const dateKey = todayKey();
  const begin = () => dispatch({ type: 'START_DAY', day, dateKey, career: loadCareer(), visits: visitCounts() });
  const start = () => {
    if (!ready) return;
    begin();
  };
  useEffect(() => {
    if (!ui.shopOpen) setWallet(loadCareer().wallet);
  }, [ui.shopOpen]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const u = useGameStore.getState().ui;
      if (e.key === 'Enter' && useGameStore.getState().game.phase === 'TITLE' && !u.settingsOpen && !u.helpOpen && !u.shopOpen && !u.introOpen && !u.notebookOpen && !(e.target instanceof HTMLButtonElement)) start();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  return (
    <div className="shop-intro absolute inset-0 z-40">
      {firstVisit || ui.introOpen ? (
        <Intro onDone={() => { setFirstVisit(false); setUi({ introOpen: false }); }} />
      ) : <div className="shop-bubble">
        <h1>스!프린트</h1>
        <div className="role-line">달려라! 제본실 인턴!</div>
        <div className="choose-day">
          <button className="btn h-10 w-10 text-[18px]" onClick={() => setDay((d) => Math.max(1, d - 1))} disabled={day <= 1}>
            ‹
          </button>
          <div className="w-[140px]">
            <div className="text-[24px] font-black">Day {day}</div>
            <div className="text-[12px] text-ink-soft">{best[day] !== undefined ? `최고 ${formatWon(best[day])}` : '기록 없음'}</div>
          </div>
          <button className="btn h-10 w-10 text-[18px]" onClick={() => setDay((d) => Math.min(unlocked, d + 1))} disabled={day >= unlocked}>
            ›
          </button>
        </div>
        <button className="open-shop" onClick={start} disabled={!ready}>
          {ready ? (
            <>
              출근하기 <span className="hint-key text-[12px] text-white/80">Enter</span>
            </>
          ) : (
            '불러오는 중…'
          )}
        </button>
        <div className="intro-help">
          <button onClick={() => setUi({ shopOpen: true })}>장비 구매 · {formatWon(wallet)}</button>
          <button onClick={() => setUi({ notebookOpen: true })}>사내 인물수첩</button>
          <button onClick={() => setUi({ helpOpen: true })}>게임 방법</button>
          <button onClick={() => setUi({ settingsOpen: true })}>설정</button>
        </div>
      </div>}
    </div>
  );
}

/** 하루가 끝나면 지갑·소모품·장비를 저장 */
function useCareerSaver() {
  useEffect(
    () =>
      useGameStore.subscribe((st, prev) => {
        if (st.game.phase === 'DAY_END' && prev.game.phase !== 'DAY_END') saveCareer(careerOf(st.game));
      }),
    [],
  );
}

export function App() {
  useGameLoop();
  useKeyboard();
  useFxSounds();
  useNotebookSync();
  useCareerSaver();
  const stage = useStageLayout();
  const mobile = stage.mode === 'mobile';
  const phase = useGame((g) => g.phase);
  const actions = useDayEndActions();
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const art = new Image();
    art.onload = () => setReady(true);
    art.onerror = () => setReady(true);
    art.src = ART;
    const pets = new Image();
    pets.src = PETS;
  }, []);

  return (
    <LayoutContext.Provider value={stage.mode}>
      <div className="flex h-full w-full items-center justify-center overflow-clip">
        <div className="relative shrink-0 overflow-clip" style={{width: stage.width * stage.scale, height: stage.height * stage.scale}}>
        <div
          className={`stage absolute left-0 top-0 overflow-clip bg-paper ${mobile ? 'portrait' : 'wide'} ${stage.height < 1460 ? 'short' : ''}`}
          style={{ width: stage.width, height: stage.height, transform: `scale(${stage.scale})`, transformOrigin: 'top left', flex: 'none' }}
        >
          <div className="shop-host" inert={phase==='TITLE'||phase==='DAY_END'}><PrintShop/></div>
          {phase === 'TITLE' && <TitleScreen ready={ready} />}
          {phase === 'DAY_END' && <DayEndModal onNext={actions.next} onRetry={actions.retry} onTitle={actions.title} />}
          <PauseOverlay />
          <MeetToast />
          <NotebookModal />
          <HelpModal />
          <Workshop />
          <Settings />
        </div>
        </div>
      </div>
    </LayoutContext.Provider>
  );
}
