# 굿프린터, 그레잇프린터

본사 3층 제본실에 첫 출근한 신입 직원이 되어, 동료들의 인쇄·복사·스캔 요청을 받아 복합기를 맞추고, 스테이플을 찍어 손에 건네주는 2D 캐주얼 오피스 시뮬레이션 웹게임입니다.

- **프론트엔드**: Vite + React + TypeScript + Tailwind CSS v4 + Zustand
- **호스팅**: Cloudflare Pages (`dist/`)
- **API(선택)**: Cloudflare Workers + KV (일일 랭킹·공유 코드). 미설정 시 `localStorage` 폴백으로 단독 동작
- **CI**: GitHub Actions (`typecheck` → `test` → `build`, 선택적 Pages 배포)

## 빠른 시작

```bash
npm install
```

```bash
npm run dev
```

| 스크립트 | 내용 |
| --- | --- |
| `npm run dev` | 개발 서버 (http://localhost:5173) |
| `npm run typecheck` | 앱·설정·워커 타입 검사 |
| `npm test` | 게임 로직 단위 테스트 (Vitest) |
| `npm run build` | `dist/` 빌드 |
| `npm run deploy` | 빌드 후 `wrangler pages deploy dist` |
| `npm run deploy:api` | API Worker 배포 (`workers/wrangler.toml`) |

밸런스 시뮬레이션(자동 플레이어로 하루 결과 출력): `VITE_SIM=1 npx vitest run src/state/balance.sim.test.ts --reporter=verbose`

## 화면 모드

| 모드 | 조건 | 스테이지 | 구성 |
| --- | --- | --- | --- |
| 데스크톱 | 화면이 가로로 넓을 때 | 1280×720 | 좌측 카운터 씬 / 우측 복합기 |
| 모바일 | 화면이 세로로 길 때 | 폭 720, 높이 1280~1560(화면 비율에 맞춤) | 상단 씬·주문서 → 복합기(스캐너·서식·설정·배출구·급지대) |

- 데스크톱 브라우저에서 모바일 화면을 확인하려면 주소 뒤에 `?layout=mobile`(반대는 `?layout=desktop`)을 붙입니다.
- 모바일에서는 화면 확대·축소(핀치, 더블탭)와 스크롤 바운스를 막아 화면이 고정됩니다.
- `?debug`를 붙이면 `window.__gp`로 게임 상태를 볼 수 있습니다(자동 화면 테스트용).

## 게임 루프

1. **첫 출근 인트로** — 처음 `출근하기`를 누르면 제본실 첫 출근 장면이 한 줄씩 나옵니다(탭·Enter로 넘김, 건너뛰기 가능). 타이틀의 `인트로`로 다시 볼 수 있습니다.
2. **손님의 한마디 → 요청** — 손님은 먼저 한마디("이번에는 한번에 통과해야 할 텐데요…") 하고, 약 2초 뒤 요청과 태그가 뜹니다. 한마디 하는 동안은 인내심이 줄지 않으며 말풍선을 누르면 바로 넘어갑니다.
3. **작업 종류** — `인쇄`(서식 선택) / `복사` / `스캔`. 복사·스캔은 손님이 내민 원본을 **끌어서** 복합기 위 스캐너에 놓아야 시작할 수 있습니다(다시 손님 쪽으로 끌면 돌려줌). 스캔은 종이·토너를 쓰지 않습니다.
4. **제안서는 대량** — 제안서 주문은 10부 이상으로 들어옵니다. `+`/`−`를 꾹 누르면 점점 빠르게 바뀌고, `Shift+←/→`는 5부씩 움직입니다.
5. **출력** — 종이는 진행에 맞춰 한 장씩 급지대에서 빠집니다. 용지가 떨어지면 멈추고, 복합기 앞의 용지 묶음을 같은 급지대(A4·A3·특수)로 끌어 넣으면 재개합니다. 가끔 용지가 걸리면 눌러서 빼 줍니다.
6. **스테이플** — 제본 주문은 게이지(`GOOD` 파랑 / `PERFECT` 초록 / `GOOD` 파랑)를 `Space`/배출구 탭으로 타격합니다. 첫 MISS는 무료, 이후 MISS마다 ₩300 감점, 3회 MISS면 `타점 이탈`.
7. **건네주기** — 다 된 문서는 카운터 위에 주문번호별로 쌓입니다. 손님 쪽으로 **끌어다 놓아야**(키보드는 `Space`) 정산되고, 받은 금액이 노란 동전과 `+금액`으로 떠오릅니다. 손님은 받은 뒤 한마디("와 오늘도 최고에요!", "음… 신경 좀 써주세요.") 하고, 이 말풍선은 누르지 않아도 사라집니다. 완성품을 오래 두면 팁이 줄어듭니다.
8. **소모품** — CMYK 칸에 잔량이 실제 토너 색으로 표시됩니다. 복합기 아래 `+ 주문`(또는 CMYK 칸)으로 토너(₩2,000, 14초)·용지 묶음(₩1,000~2,000, 10초)을 시키면 **복합기 앞 바닥**에 놓이고, 토너 상자는 같은 색 칸으로, 용지 묶음은 같은 급지대로 끌어 넣습니다. 배송 중인 물건은 흐린 상자와 남은 초로 보입니다.
9. **퇴근 · 장비 구매** — 하루 순매출이 지갑에 쌓이고, 지갑으로 장비를 삽니다(퇴근 화면·타이틀의 `장비 구매`). 토너 잔량·예비분·용지·장비·지갑은 기기에 저장되어 다음 날로 이어집니다.

| 장비 | 가격 | 효과 |
| --- | --- | --- |
| 더 좋은 복합기 | ₩80,000 | 출력 속도 40% 향상, 용지 걸림 없음 |
| 자동 피니셔 | ₩50,000 | 1.6초 안에 못 찍거나 빗나가면 피니셔가 GOOD으로 찍음 |
| 대용량 급지함 | ₩25,000 | 급지대 용량 2.5배 (A4 60→150장) |
| 대용량 토너 | ₩35,000 | 토너 사용량 절반 |

업무시간 09:00~18:00은 실제 150초입니다. 목표 금액 없이 화면에는 오늘 번 금액만 표시되며, 하루를 마치면 다음 날이 열립니다. 손님은 아침에 드문드문(첫 손님 뒤 12~16초 간격) 오다가 점점 잦아지며, 하루 약 14~16명이 옵니다. 주문은 `날짜 + Day` 시드로 생성되어 같은 날 같은 Day는 모든 플레이어에게 동일합니다(일일 랭킹 공정성).

### 단축키

| 키 | 동작 |
| --- | --- |
| `1`~`8` | 서식 선택 (함정 양식 포함) |
| `T` | 인쇄 → 복사 → 스캔 |
| `Q` / `W` / `E` | 흑백↔컬러 / 단면↔양면 / 용지 순환 |
| `−` `+` (`←` `→`, `Shift` 5부) | 부수 |
| `R` | 설정 초기화 |
| `Enter` | 작업 시작 |
| `Space` | 스테이플 타격 · 없으면 완성품 건네주기 |
| `G` | 원본을 스캐너에 올리기 → 건네주기 |
| `F` | 지금 고른 용지의 급지대 채우기(복합기 앞에 묶음이 있을 때) |
| `P` / `Esc` | 일시정지 |
| `M` | 음소거 (기본 음소거로 시작) |
| `?` | 도움말 |

## 상태 머신

`src/state/gameMachine.ts` — 순수 리듀서(`gameReducer`)로 구현되어 테스트가 쉽습니다. Zustand 스토어(`src/state/store.ts`)가 이를 감쌉니다. 주문 접수·출력·제본·전달은 서로 독립적으로 굴러가고, `phase`는 화면용 힌트입니다.

```
주문(대기열) → 카운터(한마디 → 요청) → [원본 받기 → 스캐너] → 출력(급지·토너) → (제본) → 완성품 → 건네주기 → 정산
```

효과음 등 부수효과는 리듀서가 쌓는 `fx` 이벤트 큐를 `useFxSounds` 훅이 소비해 처리합니다. 날을 넘는 살림(지갑·장비·소모품)은 `src/utils/career.ts`가 `localStorage`에 저장합니다.

## 폴더 구조

```text
├── .github/workflows/ci.yml
├── public/
│   ├── _headers, _redirects
│   ├── fonts/              # Galmuri(OFL), Freesentation woff2 (선택)
│   └── assets/
│       ├── print-shop.png  # 가게·복합기 일러스트 아틀라스 (1671×941)
│       └── shop-pets.png   # 손님 동물 + 제본실 직원 아틀라스 (1448×1086)
├── src/
│   ├── data/        forms.ts, orders.ts (주문·대사 생성)
│   ├── state/       gameMachine.ts, store.ts, hooks.ts, layout.ts
│   ├── utils/       scoring.ts, career.ts, sound.ts, api.ts, rng.ts
│   └── components/  PrintShop.tsx (게임 화면), drag.tsx (끌어서 놓기), Office.tsx (인트로·장비 구매), SettlementModal.tsx
├── docs/reference/  디자인 목업 원본
├── workers/         leaderboard.ts, wrangler.toml   # 선택: KV 기반 랭킹/공유 API
├── wrangler.toml    # Pages 설정
└── README.md
```

Vite 번들 출력 경로는 `/_app/`으로 바꿔 두었습니다. `/assets/`는 교체 가능한 이미지 에셋 전용입니다.

## 배포

### Cloudflare Pages (GitHub 연동 권장)

1. Cloudflare 대시보드 → Workers & Pages → Create → Pages → GitHub 저장소 연결
2. 빌드 명령 `npm run build`, 출력 디렉터리 `dist`, 환경 변수 `NODE_VERSION=22`
3. (API 사용 시) Build 환경 변수에 `VITE_API_BASE=https://good-printer-api.<계정>.workers.dev`

CLI로 배포하려면 `npx wrangler login` 후 `npm run deploy`.
GitHub Actions에서 배포하려면 저장소 Secrets에 `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`를 등록하세요. 없으면 배포 잡은 건너뜁니다.

### API Worker (선택)

```bash
npx wrangler kv namespace create GP_KV
```

출력된 id를 `workers/wrangler.toml`의 `REPLACE_WITH_KV_NAMESPACE_ID`에 넣고, `ALLOWED_ORIGINS`에 Pages 도메인을 적은 뒤:

```bash
npm run deploy:api
```

| 메서드 | 경로 | 설명 |
| --- | --- | --- |
| `POST` | `/api/scores` | `{ date, name, day, net, perfect }` 기록 |
| `GET` | `/api/leaderboard?date=YYYY-MM-DD` | 상위 10명 |
| `POST` | `/api/share` | 하루 결과 저장 → `{ code }` |
| `GET` | `/api/share/:code` | 공유 결과 조회 |

KV는 원자적 갱신을 보장하지 않으므로 동시 제출이 많아지면 D1 또는 Durable Object로 옮기는 것을 권장합니다.
