import type { ReactNode } from 'react';
import type { FormDef } from '../data/forms';
import type { ColorMode } from '../types';

/** 서식 미리보기 (CSS 드로잉). 스프라이트가 없을 때의 기본 표현이기도 합니다. */
export function MiniDoc({ form, color = 'color', scale = 1, className = '' }: { form: FormDef; color?: ColorMode; scale?: number; className?: string }) {
  const W = 120 * scale;
  const H = 168 * scale;
  const line = (w: string, key: number) => <div key={key} className="rounded-sm bg-ink/25" style={{ width: w, height: Math.max(2, 3 * scale) }} />;
  const fs = 11 * scale;

  let body: ReactNode;
  switch (form.layout) {
    case 'approval': {
      const boxes = form.id === 'draft_memo' ? 1 : 3;
      body = (
        <>
          <div className="flex justify-end gap-[2px]">
            {Array.from({ length: boxes }, (_, i) => (
              <div key={i} className="border border-ink/70 bg-white" style={{ width: 18 * scale, height: 20 * scale }} />
            ))}
          </div>
          <div className="mt-1 flex flex-col gap-[3px]">{['90%', '70%', '85%', '60%', '80%', '50%'].map(line)}</div>
        </>
      );
      break;
    }
    case 'table':
      body = (
        <div className="mt-1 grid grid-cols-3 border border-ink/60" style={{ gap: 0 }}>
          {Array.from({ length: form.id === 'expense_old' ? 9 : 12 }, (_, i) => (
            <div key={i} className="border border-ink/30" style={{ height: 11 * scale, background: i < 3 ? form.tint : 'white' }} />
          ))}
        </div>
      );
      break;
    case 'cert':
      body = (
        <>
          <div className="mt-1 flex flex-col items-center gap-[3px]">{['80%', '80%', '60%', '70%'].map(line)}</div>
          <div className="mt-2 ml-auto mr-1 rounded-full border-2 border-[#E0577A] text-center font-black text-[#E0577A]" style={{ width: 22 * scale, height: 22 * scale, fontSize: 8 * scale, lineHeight: `${18 * scale}px` }}>
            {form.id === 'employment_en' ? 'SEAL' : '印'}
          </div>
        </>
      );
      break;
    case 'letter':
      body = (
        <>
          <div className="mt-1 flex flex-col gap-[3px]">
            <div className="text-ink/70" style={{ fontSize: 7 * scale }}>수신: ○○부서</div>
            {['95%', '90%', '92%', '70%', '88%'].map(line)}
          </div>
          <div className="mt-1 text-right text-ink/70" style={{ fontSize: 7 * scale }}>발신 OO회사</div>
        </>
      );
      break;
    case 'labels':
      body = (
        <div className="mt-1 grid grid-cols-3 gap-[2px]">
          {Array.from({ length: 15 }, (_, i) => (
            <div key={i} className="rounded-sm border border-ink/40" style={{ height: 13 * scale, background: form.tint }} />
          ))}
        </div>
      );
      break;
  }

  return (
    <div
      className={`relative overflow-hidden rounded-[4px] border-2 border-ink bg-white p-[6%] ${className}`}
      style={{ width: W, height: H, filter: color === 'mono' ? 'grayscale(1)' : undefined }}
    >
      <div className="rounded-sm text-center font-black" style={{ background: form.tint, fontSize: fs, lineHeight: `${fs * 1.6}px` }}>
        {form.id === 'employment_en' ? 'CERTIFICATE' : form.name.replace(/\(.*\)/, '')}
      </div>
      {body}
      <div className="absolute bottom-[4%] left-[6%] text-ink/60" style={{ fontSize: 7.5 * scale }}>
        {form.note}
      </div>
    </div>
  );
}
