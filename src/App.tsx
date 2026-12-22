import { useEffect, useState } from 'react';
import { useGame, useGameStore } from './state/store';
import { useFxSounds, useGameLoop, useKeyboard } from './state/hooks';
import { LayoutContext, useStageLayout } from './state/layout';
import { ART, PrintShop } from './components/PrintShop';
import './shop.css';
import { DayEndModal, useDayEndActions } from './components/SettlementModal';
import { getBestByDay, getUnlockedDay } from './utils/api';
import { todayKey } from './utils/rng';
import { formatWon } from './utils/scoring';

const SHORTCUTS: [string, string][] = [
  ['1 ~ 8', '서식 선택'],
  ['Q', '흑백 / 컬러'],
  ['W', '단면 / 양면'],
  ['E', '용지 A4 → A3 → 특수'],
  ['− / + (← / →)', '부수 조정'],
  ['R', '설정 기본값'],
  ['Enter', '인쇄 시작'],
  ['Space', '스테이플 타격'],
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
          <li>설정은 인쇄할 때마다 기본값(흑백·단면·A4·1부)으로 돌아갑니다. 바뀐 것만 조정하세요.</li>
          <li>인쇄 중(스풀링)에도 다음 손님 설정을 미리 준비할 수 있습니다.</li>
          <li>스테이플 주문은 게이지 중앙에 맞춰 배출구를 누르세요. 첫 실수는 무료이며 3회 실패하면 제본 오류입니다.</li>
          <li>선반의 ‘다른 서식’에서 구양식·영문·메모를 볼 수 있습니다.</li>
          <li>결과는 손님 말풍선에 표시됩니다. 선택한 서식과 부수가 적힌 창을 누르면 설정이 초기화됩니다.</li>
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
  if (!paused) return null;
  return (
    <div className="absolute inset-0 z-30 flex items-center justify-center bg-night/45">
      <div className="anim-pop panel flex w-[320px] flex-col items-center gap-3 p-6">
        <div className="text-[26px] font-black">일시정지</div>
        <button className="btn btn-primary h-11 w-full" onClick={() => dispatch({ type: 'TOGGLE_PAUSE' })}>
          계속하기
        </button>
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
  const [unlocked] = useState(getUnlockedDay);
  const [best] = useState(getBestByDay);
  const [day, setDay] = useState(unlocked);
  const dateKey = todayKey();
  const start = () => ready && dispatch({ type: 'START_DAY', day, dateKey });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter' && !useGameStore.getState().ui.helpOpen && !(e.target instanceof HTMLButtonElement)) start();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  return (
    <div className="shop-intro absolute inset-0 z-40">
      <div className="shop-bubble">
        <h1>오늘도 잘 부탁해요! ♡</h1>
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
              영업 시작 <span className="hint-key text-[12px] text-white/80">Enter</span>
            </>
          ) : (
            '불러오는 중…'
          )}
        </button>
        <div className="intro-help">
          <span>{dateKey}</span>·
          <button className="underline" onClick={() => setUi({ helpOpen: true })}>
            게임 방법
          </button>
        </div>
      </div>
    </div>
  );
}

export function App() {
  useGameLoop();
  useKeyboard();
  useFxSounds();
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
          <HelpModal />
        </div>
        </div>
      </div>
    </LayoutContext.Provider>
  );
}
