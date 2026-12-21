import { useEffect, useState } from 'react';

export type AssetStatus = 'loading' | 'loaded' | 'missing';

interface Entry {
  status: AssetStatus;
  promise: Promise<AssetStatus>;
}

const cache = new Map<string, Entry>();

/**
 * 이미지 에셋을 로드합니다. 파일이 없거나(SPA 폴백으로 HTML이 돌아오는 경우 포함)
 * 디코딩에 실패하면 'missing'으로 처리되어 Canvas 폴백 드로잉이 대신 사용됩니다.
 */
export function loadAsset(src: string): Promise<AssetStatus> {
  const hit = cache.get(src);
  if (hit) return hit.promise;
  const entry: Entry = {
    status: 'loading',
    promise: new Promise<AssetStatus>((resolve) => {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => {
        entry.status = img.naturalWidth > 0 ? 'loaded' : 'missing';
        resolve(entry.status);
      };
      img.onerror = () => {
        entry.status = 'missing';
        resolve('missing');
      };
      img.src = src;
    }),
  };
  cache.set(src, entry);
  return entry.promise;
}

export function assetStatus(src: string): AssetStatus {
  return cache.get(src)?.status ?? 'loading';
}

export function preloadAssets(srcs: string[]): Promise<Record<string, AssetStatus>> {
  return Promise.all(srcs.map(async (s) => [s, await loadAsset(s)] as const)).then(Object.fromEntries);
}

export function useAsset(src: string | undefined): AssetStatus {
  const [status, setStatus] = useState<AssetStatus>(() => (src ? assetStatus(src) : 'missing'));
  useEffect(() => {
    if (!src) {
      setStatus('missing');
      return;
    }
    let alive = true;
    setStatus(assetStatus(src));
    loadAsset(src).then((s) => alive && setStatus(s));
    return () => {
      alive = false;
    };
  }, [src]);
  return status;
}
