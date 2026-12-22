/**
 * 주문 식별 색. 흑백 문서에 붙이는 포스트잇·인덱스 스티커 색으로만 씀.
 * 빨강 계열은 긴급·실패 전용이라 넣지 않음.
 * 동시에 살아 있을 수 있는 주문 수(대기 4 + 접수 1 + 출력 1 + 배출구·스테이플러·수령 3)보다 넉넉하게 12색.
 */
export const ORDER_TINTS = [
  { hex: '#FFE58A', name: '노랑' },
  { hex: '#9DE5C1', name: '민트' },
  { hex: '#9DD8FF', name: '하늘' },
  { hex: '#CBB5FF', name: '라벤더' },
  { hex: '#FFD0A6', name: '살구' },
  { hex: '#8DE2E0', name: '청록' },
  { hex: '#D9F08A', name: '연두' },
  { hex: '#FFC6E6', name: '분홍' },
  { hex: '#B9C6FF', name: '페리윙클' },
  { hex: '#E8D4A8', name: '모래' },
  { hex: '#C9E3B4', name: '세이지' },
  { hex: '#E9BDF3', name: '연보라' },
] as const;

export const tintHex = (i: number | undefined) => ORDER_TINTS[(i ?? 0) % ORDER_TINTS.length].hex;
