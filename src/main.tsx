import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import { App } from './App';

// 모바일 화면 고정: iOS Safari는 user-scalable=no 를 무시하므로 제스처 이벤트를 직접 막습니다.
const block = (e: Event) => e.preventDefault();
for (const type of ['gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(type, block, { passive: false });
document.addEventListener(
  'touchmove',
  (e) => {
    const canScroll = e.target instanceof Element && e.target.closest('input,.nb-page,.shop-ink');
    if (e.touches.length > 1 || !canScroll) e.preventDefault();
  },
  { passive: false },
);
// 더블탭 확대는 CSS touch-action: none 으로 막음 (touchend 를 막으면 빠른 연타 클릭이 사라지므로 건드리지 않음)
document.addEventListener('contextmenu', block);
document.addEventListener('dblclick', block, { passive: false });

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
