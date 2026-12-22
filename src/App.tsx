import { useEffect, useState } from 'react';
import { useGame, useGameStore } from './state/store';
import { useFxSounds, useGameLoop, useKeyboard } from './state/hooks';
import { LayoutContext, useStageLayout } from './state/layout';
import { DESKTOP_SCENE, MOBILE_SCENE } from './data/sceneLayouts';
import { Header } from './components/Header';
import { CounterPanel } from './components/CounterPanel';
import { CopierWorkspace, MobileWorkspace } from './components/CopierWorkspace';
import { DayEndModal, useDayEndActions } from './components/SettlementModal';
import { Sprite } from './components/Sprite';
import { ASSETS, ALL_ASSETS } from './data/assets';
import { drawPaperBackground } from './utils/fallbackArt';
import { preloadAssets } from './utils/assetLoader';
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
          <li>비슷한 함정 양식(구양식·영문·메모)에 주의하세요.</li>
          <li>주문과 맞게 뽑았는지는 출력이 끝난 뒤 서식 선택 위에 결과 카드로 잠시 나옵니다.</li>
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
      if (e.key === 'Enter') start();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  return (
    <div className="title-back absolute inset-0 z-40 flex items-center justify-center bg-cream/60">
      <div className="anim-pop panel start-card flex w-[560px] flex-col items-center px-10 py-8 text-center">
        <img className="mascot" src="/assets/sprites/customer_intern.png" alt="" />
        <small>GOOD PRINTER, GREAT PRINTER</small>
        <h1 className="mt-1 text-[44px] font-black leading-tight">
          굿프린터,
          <br />
          <span style={{ color: 'inherit' }}>그레잇</span>프린터
        </h1>
        <p className="mt-3 text-[15px] text-ink-soft">주문대로 인쇄하고, 타이밍에 맞춰 철심을 찍으세요.</p>
        <div className="mt-5 flex items-center gap-3">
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
        <button className="btn btn-primary mt-5 h-14 w-[260px] text-[20px]" onClick={start} disabled={!ready}>
          {ready ? (
            <>
              영업 시작 <span className="hint-key text-[12px] text-white/80">Enter</span>
            </>
          ) : (
            '불러오는 중…'
          )}
        </button>
        <div className="mt-4 flex items-center gap-3 text-[12px] text-ink-soft">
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
    // 인물은 도트 에셋만 쓰므로, 이미지가 준비된 뒤에 영업을 시작할 수 있게 함
    preloadAssets(ALL_ASSETS).then(() => setReady(true));
  }, []);

  return (
    <LayoutContext.Provider value={stage.mode}>
      <div className="flex h-full w-full items-center justify-center overflow-clip">
        <div className="relative shrink-0 overflow-clip" style={{width: stage.width * stage.scale, height: stage.height * stage.scale}}>
        <div
          className={`stage absolute left-0 top-0 overflow-clip bg-paper ${mobile ? 'portrait' : 'wide'} ${stage.height < 1460 ? 'short' : ''}`}
          style={{ width: stage.width, height: stage.height, transform: `scale(${stage.scale})`, transformOrigin: 'top left', flex: 'none' }}
        >
          <div className="absolute inset-0">
            <Sprite src={ASSETS.background} width={stage.width} height={stage.height} draw={drawPaperBackground} drawKey={`${stage.width}x${stage.height}`} fit="cover" alt="" />
          </div>
          {mobile ? (
            <div className="relative flex h-full flex-col">
              <Header />
              <CounterPanel layout={MOBILE_SCENE} />
              <MobileWorkspace />
            </div>
          ) : (
            <div className="relative flex h-full flex-col">
              <Header />
              <main className="flex h-[670px] gap-[16px] pb-[14px] pl-[12px] pt-[10px]">
                <CounterPanel layout={DESKTOP_SCENE} />
                <CopierWorkspace />
              </main>
            </div>
          )}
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
