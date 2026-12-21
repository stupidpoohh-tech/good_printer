/**
 * 카운터 씬 배치값. 씬 이미지가 바뀌면(정식 분리 에셋 등) 이 숫자만 맞추면 됩니다.
 * 모든 값은 해당 씬의 표시 좌표(px)입니다.
 */
export interface SceneLayout {
  /** 씬 이미지 표시 크기 */
  width: number;
  height: number;
  /** 패널(컨테이너) 높이 — 이미지보다 작으면 아래가 잘림 */
  panelHeight: number;
  scene: string;
  front: string;
  /** 카운터 상판 앞선 y (고객 이미지 하단이 닿는 선) */
  counterLineY: number;
  /** 카운터 앞면의 가로선들 y */
  frontLines: number[];
  /** 카운터 오른쪽 끝 x (없으면 전체 폭) */
  counterRight?: number;
  customer: { w: number; h: number; cx: number };
  tipJar: { left: number; top: number; w: number; h: number };
  bubble: { left: number; right: number; top: number };
  queue: { left: number; top: number };
  info: { left: number; top: number; width: number };
  rounded: boolean;
}

/** 데스크톱(가로) 좌측 패널 — scene_counter.png */
export const DESKTOP_SCENE: SceneLayout = {
  width: 428,
  height: 670,
  panelHeight: 646,
  scene: '/assets/scene_counter.png',
  front: '/assets/counter_front.png',
  counterLineY: 386,
  frontLines: [440, 457, 575],
  customer: { w: 200, h: 242, cx: 285 },
  tipJar: { left: 356, top: 343, w: 62, h: 84 },
  bubble: { left: 12, right: 12, top: 70 },
  queue: { left: 12, top: 12 },
  info: { left: 16, top: 471, width: 396 },
  rounded: true,
};

/** 모바일(세로) 상단 씬 — scene_counter_wide.png (목업 씬 전체 폭) */
export const MOBILE_SCENE: SceneLayout = {
  width: 720,
  height: 528,
  panelHeight: 528,
  scene: '/assets/scene_counter_wide.png',
  front: '/assets/counter_front_wide.png',
  counterLineY: 306,
  frontLines: [349, 362, 456],
  counterRight: 397,
  customer: { w: 158, h: 191, cx: 248 },
  tipJar: { left: 318, top: 272, w: 50, h: 67 },
  bubble: { left: 150, right: 24, top: 14 },
  queue: { left: 420, top: 372 },
  info: { left: 16, top: 372, width: 366 },
  rounded: false,
};
