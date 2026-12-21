/**
 * 에셋 이미지가 없을 때 쓰는 Canvas 폴백 드로잉.
 * 따뜻한 파스텔·크림 톤 + 짙은 갈색 외곽선 규칙을 따릅니다.
 */
export const OUTLINE = '#3B2A20';

export type DrawFn = (ctx: CanvasRenderingContext2D, w: number, h: number) => void;

function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function fillStroke(ctx: CanvasRenderingContext2D, fill: string, lw = 4) {
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = lw;
  ctx.strokeStyle = OUTLINE;
  ctx.stroke();
}

export const drawBackground: DrawFn = (ctx, w, h) => {
  // 벽
  ctx.fillStyle = '#FFF1DA';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#FFE8C6';
  for (let x = 0; x < w; x += 48) ctx.fillRect(x, 0, 24, h * 0.62);
  // 걸레받이 & 바닥
  ctx.fillStyle = '#E9CFA8';
  ctx.fillRect(0, h * 0.62, w, h * 0.38);
  ctx.strokeStyle = 'rgba(59,42,32,0.18)';
  ctx.lineWidth = 2;
  for (let y = h * 0.66; y < h; y += 28) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }
  ctx.fillStyle = '#C99F73';
  ctx.fillRect(0, h * 0.6, w, h * 0.025);
  // 창문
  rr(ctx, w * 0.03, h * 0.1, w * 0.16, h * 0.24, 12);
  fillStroke(ctx, '#CDEEFE');
  ctx.beginPath();
  ctx.moveTo(w * 0.11, h * 0.1);
  ctx.lineTo(w * 0.11, h * 0.34);
  ctx.moveTo(w * 0.03, h * 0.22);
  ctx.lineTo(w * 0.19, h * 0.22);
  ctx.stroke();
  // 벽시계
  ctx.beginPath();
  ctx.arc(w * 0.24, h * 0.14, h * 0.045, 0, Math.PI * 2);
  fillStroke(ctx, '#FFFDF7');
  ctx.beginPath();
  ctx.moveTo(w * 0.24, h * 0.14);
  ctx.lineTo(w * 0.24, h * 0.115);
  ctx.moveTo(w * 0.24, h * 0.14);
  ctx.lineTo(w * 0.255, h * 0.15);
  ctx.stroke();
  // 화분
  rr(ctx, w * 0.245, h * 0.47, w * 0.035, h * 0.12, 6);
  fillStroke(ctx, '#E59A6B');
  ctx.beginPath();
  ctx.ellipse(w * 0.262, h * 0.44, w * 0.03, h * 0.06, 0, 0, Math.PI * 2);
  fillStroke(ctx, '#9BD8A7');
};

export interface CustomerLook {
  skin: string;
  hair: string;
  shirt: string;
  accent: string;
}

export type Mood = 'happy' | 'neutral' | 'worried' | 'angry';

export function drawCustomer(look: CustomerLook, mood: Mood): DrawFn {
  return (ctx, w, h) => {
    const cx = w / 2;
    // 몸통
    rr(ctx, cx - w * 0.32, h * 0.56, w * 0.64, h * 0.5, w * 0.18);
    fillStroke(ctx, look.shirt);
    // 넥타이/포인트
    ctx.beginPath();
    ctx.moveTo(cx, h * 0.6);
    ctx.lineTo(cx - w * 0.05, h * 0.68);
    ctx.lineTo(cx, h * 0.82);
    ctx.lineTo(cx + w * 0.05, h * 0.68);
    ctx.closePath();
    fillStroke(ctx, look.accent, 3);
    // 머리
    const hr = w * 0.27;
    const hy = h * 0.36;
    ctx.beginPath();
    ctx.arc(cx, hy, hr, 0, Math.PI * 2);
    fillStroke(ctx, look.skin);
    // 머리카락
    ctx.beginPath();
    ctx.arc(cx, hy - 2, hr + 2, Math.PI * 1.02, Math.PI * 1.98);
    ctx.quadraticCurveTo(cx + hr * 0.4, hy - hr * 0.35, cx - hr * 0.2, hy - hr * 0.45);
    ctx.quadraticCurveTo(cx - hr * 0.7, hy - hr * 0.3, cx - hr - 2, hy - 2);
    ctx.closePath();
    fillStroke(ctx, look.hair);
    // 볼
    ctx.fillStyle = 'rgba(255,140,140,0.35)';
    ctx.beginPath();
    ctx.ellipse(cx - hr * 0.55, hy + hr * 0.28, hr * 0.16, hr * 0.1, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + hr * 0.55, hy + hr * 0.28, hr * 0.16, hr * 0.1, 0, 0, Math.PI * 2);
    ctx.fill();
    // 눈
    ctx.fillStyle = OUTLINE;
    const ey = hy + hr * 0.05;
    for (const dx of [-0.35, 0.35]) {
      ctx.beginPath();
      ctx.ellipse(cx + hr * dx, ey, hr * 0.07, hr * 0.1, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    // 눈썹 (화남/걱정)
    ctx.lineWidth = 3;
    ctx.strokeStyle = OUTLINE;
    if (mood === 'angry' || mood === 'worried') {
      const tilt = mood === 'angry' ? 1 : -1;
      ctx.beginPath();
      ctx.moveTo(cx - hr * 0.5, ey - hr * 0.22 - tilt * hr * 0.06);
      ctx.lineTo(cx - hr * 0.2, ey - hr * 0.22 + tilt * hr * 0.06);
      ctx.moveTo(cx + hr * 0.5, ey - hr * 0.22 - tilt * hr * 0.06);
      ctx.lineTo(cx + hr * 0.2, ey - hr * 0.22 + tilt * hr * 0.06);
      ctx.stroke();
    }
    // 입
    ctx.beginPath();
    const my = hy + hr * 0.42;
    if (mood === 'happy') ctx.arc(cx, my - hr * 0.08, hr * 0.18, 0.15 * Math.PI, 0.85 * Math.PI);
    else if (mood === 'neutral') {
      ctx.moveTo(cx - hr * 0.14, my);
      ctx.lineTo(cx + hr * 0.14, my);
    } else ctx.arc(cx, my + hr * 0.12, hr * 0.16, 1.15 * Math.PI, 1.85 * Math.PI);
    ctx.stroke();
    if (mood === 'angry') {
      ctx.fillStyle = '#FF6B6B';
      ctx.font = `bold ${Math.round(hr * 0.5)}px sans-serif`;
      ctx.fillText('💢', cx + hr * 0.55, hy - hr * 0.55);
    }
  };
}

export function drawTipJar(coins: number): DrawFn {
  return (ctx, w, h) => {
    const n = Math.min(14, coins);
    // 동전
    for (let i = 0; i < n; i++) {
      const col = i % 4;
      const row = Math.floor(i / 4);
      ctx.beginPath();
      ctx.ellipse(w * (0.3 + col * 0.13), h * (0.86 - row * 0.1), w * 0.08, h * 0.04, 0, 0, Math.PI * 2);
      ctx.fillStyle = i % 3 === 0 ? '#F5C451' : '#FFD873';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#B07E1C';
      ctx.stroke();
    }
    // 유리병
    rr(ctx, w * 0.14, h * 0.22, w * 0.72, h * 0.74, w * 0.16);
    ctx.fillStyle = 'rgba(205,238,254,0.35)';
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = OUTLINE;
    ctx.stroke();
    rr(ctx, w * 0.22, h * 0.1, w * 0.56, h * 0.14, 6);
    fillStroke(ctx, '#E9CFA8');
    // 라벨
    rr(ctx, w * 0.26, h * 0.4, w * 0.48, h * 0.18, 4);
    fillStroke(ctx, '#FFFDF7', 2);
    ctx.fillStyle = OUTLINE;
    ctx.font = `bold ${Math.round(h * 0.12)}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('TIP', w / 2, h * 0.495);
  };
}

export function drawStapler(pressed: boolean): DrawFn {
  return (ctx, w, h) => {
    // 받침
    rr(ctx, w * 0.08, h * 0.7, w * 0.84, h * 0.2, 10);
    fillStroke(ctx, '#6B5A4E');
    // 팔
    ctx.save();
    ctx.translate(w * 0.82, h * 0.66);
    ctx.rotate(pressed ? 0 : -0.28);
    rr(ctx, -w * 0.78, -h * 0.2, w * 0.82, h * 0.2, 12);
    fillStroke(ctx, '#FF8A8A');
    rr(ctx, -w * 0.7, -h * 0.17, w * 0.5, h * 0.05, 4);
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.fill();
    ctx.restore();
    // 경첩
    ctx.beginPath();
    ctx.arc(w * 0.84, h * 0.64, h * 0.07, 0, Math.PI * 2);
    fillStroke(ctx, '#D9C3AE', 3);
  };
}

export function drawSheet(tint: string): DrawFn {
  return (ctx, w, h) => {
    rr(ctx, 2, 2, w - 4, h - 4, 3);
    fillStroke(ctx, '#FFFDF7', 2);
    ctx.fillStyle = tint;
    ctx.fillRect(6, 6, w - 12, h * 0.14);
    ctx.fillStyle = 'rgba(59,42,32,0.25)';
    for (let y = h * 0.3; y < h - 8; y += h * 0.12) ctx.fillRect(8, y, w - 16, 2);
  };
}

// ── 1-bit 카운터 씬 폴백 (씬 이미지 누락 시) ──
interface SceneLines {
  height: number;
  counterLineY: number;
  frontLines: number[];
  counterRight?: number;
}

function hline(ctx: CanvasRenderingContext2D, y: number, w: number, lw = 3) {
  ctx.fillStyle = '#111';
  ctx.fillRect(0, y - lw / 2, w, lw);
}

function drawFront(ctx: CanvasRenderingContext2D, w: number, top: number, bottom: number, lines: number[], right?: number) {
  const cw = right ?? w;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, top, w, bottom - top);
  hline(ctx, top, cw);
  for (const y of lines) hline(ctx, y, cw);
  if (right) ctx.fillRect(right - 3, top, 3, lines[lines.length - 1] - top);
}

export function makeCounterSceneDraw(l: SceneLines): DrawFn {
  return (ctx, w, h) => {
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#111';
    ctx.lineWidth = 3;
    const doorTop = l.counterLineY * 0.27;
    ctx.strokeRect(20, doorTop, 140, l.counterLineY - doorTop);
    ctx.strokeRect(34, doorTop + 22, 112, l.counterLineY * 0.3);
    drawFront(ctx, w, l.counterLineY, h, l.frontLines, l.counterRight);
  };
}

/** 전경 레이어 단독 폴백(상단 = 카운터 상판 선) */
export function makeCounterFrontDraw(l: SceneLines): DrawFn {
  return (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    drawFront(ctx, w, 1, h, l.frontLines.map((y) => y - l.counterLineY + 1), l.counterRight);
  };
}

/** 스테이지 배경 폴백: 흰 종이 + 1-bit 도트 */
export const drawPaperBackground: DrawFn = (ctx, w, h) => {
  ctx.fillStyle = '#FAFAF7';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = 'rgba(17,17,17,0.08)';
  for (let y = 6; y < h; y += 12) for (let x = (y / 12) % 2 ? 6 : 0; x < w; x += 12) ctx.fillRect(x, y, 2, 2);
};
