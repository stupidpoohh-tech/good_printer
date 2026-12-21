import { createContext, useContext, useEffect, useState } from 'react';

export type LayoutMode = 'desktop' | 'mobile';

export const DESKTOP_STAGE = { width: 1280, height: 720 };
/** 모바일(세로) 스테이지: 폭 720 고정, 높이는 화면 비율에 맞춰 1280~1560 */
export const MOBILE_STAGE = { width: 720, minHeight: 1280, maxHeight: 1560 };

export interface StageLayout {
  mode: LayoutMode;
  width: number;
  height: number;
  scale: number;
}

/** ?layout=mobile / ?layout=desktop 으로 강제 가능 (데스크톱에서 모바일 화면 확인용) */
function forcedMode(): LayoutMode | null {
  if (typeof window === 'undefined') return null;
  const v = new URLSearchParams(window.location.search).get('layout');
  return v === 'mobile' || v === 'desktop' ? v : null;
}

export function computeStageLayout(vw: number, vh: number, forced: LayoutMode | null = forcedMode()): StageLayout {
  const mode: LayoutMode = forced ?? (vh > vw ? 'mobile' : 'desktop');
  if (mode === 'desktop') {
    return { mode, ...DESKTOP_STAGE, scale: Math.min(vw / DESKTOP_STAGE.width, vh / DESKTOP_STAGE.height) };
  }
  const width = MOBILE_STAGE.width;
  const height = Math.round(Math.max(MOBILE_STAGE.minHeight, Math.min(MOBILE_STAGE.maxHeight, (width * vh) / vw)));
  return { mode, width, height, scale: Math.min(vw / width, vh / height) };
}

export function useStageLayout(): StageLayout {
  const calc = () => computeStageLayout(window.innerWidth, window.innerHeight);
  const [layout, setLayout] = useState(calc);
  useEffect(() => {
    const onResize = () => setLayout(calc());
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
    };
  }, []);
  return layout;
}

export const LayoutContext = createContext<LayoutMode>('desktop');
export const useLayoutMode = () => useContext(LayoutContext);
