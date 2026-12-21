import { CUSTOMERS, customerSprite } from './orders';
import { FORMS } from './forms';

/** 에셋 경로 규칙. 파일이 없으면 Canvas/CSS 폴백으로 대체되어 게임은 계속 동작합니다. */
export const ASSETS = {
  background: '/assets/bg_base.png',
  tipJar: '/assets/sprites/tip_jar.png',
  stapler: '/assets/sprites/stapler.png',
  paper: '/assets/sprites/paper_sheet.png',
} as const;

export const ALL_ASSETS: string[] = [
  ...Object.values(ASSETS),
  ...CUSTOMERS.map((c) => customerSprite(c.id)),
  ...FORMS.map((f) => f.sprite),
];
