import { useEffect, useState } from 'react';
import { useGameStore } from '../state/store';
import { UPGRADES, buyUpgrade, loadCareer, markIntroSeen, saveCareer } from '../utils/career';
import { Art, CLERK, Pet } from './PrintShop';
import type { UpgradeId } from '../types';

const won = (n: number) => n.toLocaleString('ko-KR') + '원';

const INTRO: { who?: string; text: string }[] = [
  { text: '08:59 · 본사 3층 제본실 앞' },
  { who: '나', text: '(삑—) 사원증 태그 완료.' },
  { who: '나', text: '오늘… 제본실 인턴으로 첫 출근이다.' },
  { who: '나', text: '기안서, 제안서, 라벨지… 회사의 종이는 전부 여기를 거쳐 간다.' },
  { who: '나', text: '토너랑 용지는 떨어지기 전에 챙기고, 다 찍은 문서는 손님 손에 꼭 건네주기.' },
  { who: '나', text: '좋아. 화이팅이다!' },
];

/** 첫 출근 인트로: 한 줄씩 타자 치듯 나오고, 탭·Enter 로 넘김 */
export function Intro({ onDone }: { onDone: () => void }) {
  const [line, setLine] = useState(0);
  const [shown, setShown] = useState(0);
  const text = INTRO[line].text;
  const typing = shown < text.length;

  useEffect(() => {
    if (!typing) return;
    const t = window.setTimeout(() => setShown((n) => n + 1), 38);
    return () => window.clearTimeout(t);
  }, [typing, shown]);

  useEffect(() => {
    if (typing || line !== 0) return;
    const timer = window.setTimeout(() => { setLine(1); setShown(0); }, 950);
    return () => clearTimeout(timer);
  }, [line, typing]);
  const finish = () => {
    markIntroSeen();
    onDone();
  };
  const next = () => {
    if (typing) return setShown(text.length);
    if (line + 1 >= INTRO.length) return finish();
    setLine(line + 1);
    setShown(0);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        next();
      } else if (e.key === 'Escape') finish();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const last = line + 1 >= INTRO.length;
  return (
    <div className="intro" onClick={next} role="dialog" aria-label="첫 출근">
      <div className="intro-room">
        <div className="intro-door">
          <span>제본실</span>
          <small>BINDING ROOM · 3F</small>
        </div>
        <div className={'intro-clerk' + (line >= 1 ? ' in' : '')}>
          <Pet index={CLERK} />
          <span className="badge">인턴 · 제본실</span>
        </div>
        <div className="intro-clock" aria-hidden="true" />
        <div className="intro-notice" aria-hidden="true">
          <b>제본실 수칙</b>
          <span>1. 서식은 두 번 확인</span>
          <span>2. 원본은 꼭 돌려드리기</span>
          <span>3. 토너·용지 미리 챙기기</span>
        </div>
        <div className="intro-desk" />
        <Art className="intro-copier" box="645 413 228 165" />
      </div>
      <div className="intro-box" aria-live="polite">
        {INTRO[line].who && <b className="who">{INTRO[line].who}</b>}
        <p className={INTRO[line].who ? '' : 'caption'}>
          {text.slice(0, shown)}
          {typing && <span className="caret">▌</span>}
        </p>
        {!typing && <span className="next-mark">{last ? '제본실로 ▶' : '▼'}</span>}
      </div>
      <button
        className="intro-skip"
        onClick={(e) => {
          e.stopPropagation();
          finish();
        }}
      >
        건너뛰기
      </button>
    </div>
  );
}

function UpgradeIcon({ id }: { id: UpgradeId }) {
  if (id === 'pro') return <Art box="645 413 228 165" />;
  if (id === 'finisher') return <Art box="1472 688 129 86" />;
  if (id === 'bigTray')
    return (
      <svg viewBox="0 0 40 28" aria-hidden="true" shapeRendering="crispEdges">
        <path d="M2 6h36v20H2z" fill="white" stroke="#111" strokeWidth="2.5" />
        <path d="M2 13h36M2 20h36M16 9h8M16 16h8M16 23h8" stroke="#111" strokeWidth="2.5" />
        <path d="M6 1h28v5H6z" fill="white" stroke="#111" strokeWidth="2" />
      </svg>
    );
  return (
    <svg viewBox="0 0 40 28" aria-hidden="true" shapeRendering="crispEdges">
      {['#00B7FF', '#FF3D9A', '#FFD21F', '#111111'].map((c, i) => (
        <g key={c} transform={`translate(${2 + i * 9.5} 2)`}>
          <path d="M0 0h8v24H0z" fill="white" stroke="#111" strokeWidth="2" />
          <path d="M1 6h6v17H1z" fill={c} />
        </g>
      ))}
    </svg>
  );
}

/** 장비 구매: 번 돈으로 제본실을 업그레이드 */
export function Workshop({embedded=false}:{embedded?:boolean}) {
  const open = useGameStore((s) => s.ui.shopOpen);
  const setUi = useGameStore((s) => s.setUi);
  const [career, setCareer] = useState(loadCareer);
  const [bought, setBought] = useState<UpgradeId | null>(null);
  useEffect(() => {
    if (open) {
      setCareer(loadCareer());
      setBought(null);
    }
  }, [open]);
  if (!open && !embedded) return null;
  const buy = (id: UpgradeId) => {
    const next = buyUpgrade(career, id);
    if (!next) return;
    saveCareer(next);
    setCareer(next);
    setBought(id);
  };
  const panel=(
      <div className={embedded?'workshop inline-store':'anim-pop workshop'} onClick={(e) => e.stopPropagation()} role={embedded?'region':'dialog'} aria-label="장비 구매">
        <header>
          <h2>{embedded?'장비 상점':'제본실 장비 구매'}</h2>
          <div className="wallet">
            보유 <b>{won(career.wallet)}</b>
          </div>
        </header>
        <p className="lead">하루 순매출이 지갑에 쌓여요. 장비는 다음 근무부터 적용됩니다.</p>
        <ul>
          {UPGRADES.map((u) => {
            const owned = career.upgrades[u.id];
            const short = career.wallet < u.price;
            return (
              <li key={u.id} className={(owned ? 'owned ' : '') + (bought === u.id ? 'just' : '')}>
                <span className="icon">
                  <UpgradeIcon id={u.id} />
                </span>
                <span className="what">
                  <b>{u.name}</b>
                  <small>{u.desc}</small>
                </span>
                <button disabled={owned || short} onClick={() => buy(u.id)}>
                  {owned ? '설치됨' : won(u.price)}
                  {!owned && short && <small>잔액 부족</small>}
                </button>
              </li>
            );
          })}
        </ul>
        {!embedded && <button className="close" onClick={() => setUi({ shopOpen: false })}>
          닫기
        </button>}
      </div>
  );
  return embedded ? panel : <div className="absolute inset-0 z-[60] flex items-center justify-center bg-night/55" onClick={() => setUi({ shopOpen: false })}>{panel}</div>;
}
