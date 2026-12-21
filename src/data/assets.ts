import { CUSTOMERS, customerSprite } from './orders';
import { FORMS } from './forms';

/** 에셋 경로 규칙. 파일이 없으면 Canvas/CSS 폴백으로 대체되어 게임은 계속 동작합니다. */
export const ASSETS = {
  background: '/assets/bg_base.png',
  /** 좌측 카운터 씬(카운터 뒤 벽·문·계산대). 표시 428×670 */
  sceneCounter: '/assets/scene_counter.png',
  /** 카운터 앞면 전경: 고객 하반신을 가리는 레이어. 표시 428×285, 상단 = 카운터 상판 선 */
  counterFront: '/assets/counter_front.png',
  /** 모바일(세로)용 와이드 씬·전경. 표시 720×528 */
  sceneCounterWide: '/assets/scene_counter_wide.png',
  counterFrontWide: '/assets/counter_front_wide.png',
  tipJar: '/assets/sprites/tip_jar.png',
  stapler: '/assets/sprites/stapler.png',
  paper: '/assets/sprites/paper_sheet.png',
} as const;

export const ALL_ASSETS: string[] = [
  ...Object.values(ASSETS),
  ...CUSTOMERS.map((c) => customerSprite(c.id)),
  ...FORMS.map((f) => f.sprite),
];
