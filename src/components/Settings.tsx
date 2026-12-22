import { useEffect, useRef, useState } from 'react';
import { useGameStore } from '../state/store';
import { sound } from '../utils/sound';
import { NOTEBOOK_KEY } from '../utils/notebook';

export function Settings() {
  const open = useGameStore(s => s.ui.settingsOpen);
  return open ? <SettingsSheet /> : null;
}

function SettingsSheet() {
  const { volume, muted } = useGameStore(s => s.ui);
  const setUi = useGameStore(s => s.setUi);
  const home = useGameStore(s => s.game.phase === 'TITLE');
  const [confirm, ask] = useState(false);
  const [error, fail] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const close = () => setUi({ settingsOpen: false });

  useEffect(() => {
    const prev = document.activeElement;
    const root = panel.current!;
    const others = Array.from(root.parentElement!.children).filter((el): el is HTMLElement =>
      el instanceof HTMLElement && el !== root && !el.inert);
    others.forEach(el => { el.inert = true; });
    root.focus();
    return () => {
      others.forEach(el => { el.inert = false; });
      if (prev instanceof HTMLElement) prev.focus();
    };
  }, []);

  function adjust(level: number, silent: boolean) {
    setUi({ volume: level, muted: silent });
    sound.setVolume(level);
    sound.setMuted(silent);
    if (!silent) sound.play('press');
  }

  function reset() {
    try {
      const keys = ['gp.progress','gp.best','gp_career_v1','gp_intro_seen',NOTEBOOK_KEY,
        ...Object.keys(localStorage).filter(k => /^gp\.board\.\d{4}-?\d{2}-?\d{2}$/.test(k))];
      keys.forEach(key => localStorage.removeItem(key));
      window.location.reload();
    } catch { fail(true); }
  }

  return <div ref={panel} className="prefs-mask" role="dialog" aria-modal="true" aria-label="게임 설정" tabIndex={-1}
    onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); if (confirm) ask(false); else close(); } }}
    onClick={e => { if (e.target === e.currentTarget && !confirm) close(); }}>
    <section className="prefs">
      <header><span>제본실　/　03F</span><button aria-label="설정 닫기" onClick={close}>×</button></header>
      {confirm ? <>
        <h2>첫날부터 다시 시작할까요?</h2>
        <p>이 기기에 저장된 근무 일차, 매출 기록, 장비, 소모품, 인물수첩이 모두 지워집니다. 되돌릴 수 없습니다.</p>
        <p>닉네임과 음량 설정, 서버에 제출된 기록은 유지됩니다.</p>
        {error && <p role="alert">브라우저의 저장 공간에 접근하지 못했습니다.</p>}
        <footer><button onClick={() => ask(false)}>취소</button><button className="erase" onClick={reset}>기록 삭제</button></footer>
      </> : <>
        <h2>게임 설정</h2>
        <label htmlFor="volume">효과음 <output>{muted ? '음소거' : volume + '%'}</output></label>
        <div className="fader">
          <input id="volume" aria-label="효과음 음량" type="range" min="0" max="100" step="1" value={volume}
            onChange={e => adjust(+e.target.value, +e.target.value === 0)}/>
          <button aria-pressed={muted} onClick={() => adjust(volume || 70, !muted)}>{muted ? '소리 켜기' : '음소거'}</button>
        </div>
        <button className="pref-line" onClick={() => adjust(70, true)}>소리 설정 초기화</button>
        {home ? <>
          <button className="pref-line" onClick={() => setUi({settingsOpen:false,introOpen:true})}>첫 출근 다시 보기　▶</button>
          <button className="pref-line danger" onClick={() => ask(true)}>게임 기록 초기화</button>
        </> : <p>기록 초기화와 첫 출근 다시 보기는 타이틀 화면의 설정에서 이용할 수 있습니다.</p>}
        <footer><button onClick={close}>닫기</button></footer>
      </>}
    </section>
  </div>;
}
