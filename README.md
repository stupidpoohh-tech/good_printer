# 굿프린터, 그레잇프린터

사무실 복합기 앞에서 주문을 듣고, 서식·옵션을 맞추고, 인쇄하고, 스테이플을 정확히 찍는 2D 캐주얼 오피스 시뮬레이션 웹게임입니다. (1차 플레이어블 MVP)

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

밸런스 시뮬레이션(자동 플레이어로 하루 결과 출력): `SIM=1 npx vitest run src/state/balance.sim.test.ts --silent=false`

## 화면 모드

| 모드 | 조건 | 스테이지 | 구성 |
| --- | --- | --- | --- |
| 데스크톱 | 화면이 가로로 넓을 때 | 1280×720 | 좌측 카운터 씬 / 우측 복합기 |
| 모바일 | 화면이 세로로 길 때 | 폭 720, 높이 1280~1560(화면 비율에 맞춤) | 상단 씬 → 복합기 설정(2단) → 서식 선택(4×2) → 배출구·스테이플러 |

- 데스크톱 브라우저에서 모바일 화면을 확인하려면 주소 뒤에 `?layout=mobile`(반대는 `?layout=desktop`)을 붙입니다.
- 모바일에서는 출력 배출구 패널 아무 곳이나 탭하면 스테이플이 찍힙니다(지연이 적은 pointerdown 사용). 터치 기기에서는 단축키 표시가 숨겨집니다.
- 모드 판정과 스테이지 크기는 `src/state/layout.ts`, 씬 배치값은 `src/data/sceneLayouts.ts`에 있습니다.

## 게임 루프

1. **주문 수신** — 고객 말풍선 + 요약 태그 칩(`지출결의서`, `2부`, `양면`, `스테이플` …)
2. **최소 개입 설정** — 기본값(흑백·단면·A4·1부)에서 바뀐 것만 조정, 서식 트레이에서 양식 선택
3. **스풀링** — `인쇄 시작` 후 0.6~1.0초 배출 애니메이션. 인쇄 시점에 설정이 기본값으로 돌아가며, **스풀링 중에도 다음 손님 설정을 미리 준비**할 수 있음(병렬)
4. **스테이플** — 제본 주문은 게이지(`GOOD`/`PERFECT`/`GOOD`)를 `Space`/클릭으로 타격. 첫 MISS는 무료 재시도, 이후 MISS마다 ₩300 감점, 3회 MISS면 `타점 이탈`
5. **정산** — 출력(제본 포함)이 끝나면 서식 선택 영역 위에 **주문 vs 실제 출력 매칭 결과 카드**(항목별 ✓/✕, 제본 판정)와 매출·팁·오류 비용이 3초간 표시됩니다. 설정 중에는 맞는지 여부를 보여주지 않습니다.

모바일에서는 화면 확대·축소(핀치, 더블탭)와 스크롤 바운스를 막아 화면이 고정됩니다. 손님은 도트 스프라이트만 표시하며, 이미지가 없으면 대체 그림을 그리지 않습니다.

영업시간 09:00~18:00은 실제 150초입니다. 하루 목표 순매출은 `22,000 + (Day−1) × 6,000`원이며, 달성 시 다음 날이 열립니다. 주문은 `날짜 + Day` 시드로 생성되어 같은 날 같은 Day는 모든 플레이어에게 동일합니다(일일 랭킹 공정성).

### 단축키

| 키 | 동작 |
| --- | --- |
| `1`~`8` | 서식 선택 (함정 양식 포함) |
| `Q` / `W` / `E` | 흑백↔컬러 / 단면↔양면 / 용지 순환 |
| `−` `+` (`←` `→`) | 부수 |
| `R` | 설정 초기화 |
| `Enter` | 인쇄 시작 |
| `Space` | 스테이플 타격 |
| `P` / `Esc` | 일시정지 |
| `M` | 음소거 (기본 음소거로 시작) |
| `?` | 도움말 |

## 상태 머신

`src/state/gameMachine.ts` — 순수 리듀서(`gameReducer`)로 구현되어 테스트가 쉽습니다. Zustand 스토어(`src/state/store.ts`)가 이를 감쌉니다.

```
TITLE → ORDER_ACTIVE ⇄ CONFIGURING → SPOOLING → (STAPLING) → SETTLEMENT → ORDER_ACTIVE …
                                                                          ↘ DAY_END (영업 종료 + 손님 없음)
```

효과음 등 부수효과는 리듀서가 쌓는 `fx` 이벤트 큐를 `useFxSounds` 훅이 소비해 처리합니다.

## 폴더 구조

```text
├── .github/workflows/ci.yml
├── public/
│   ├── _headers            # 캐시 정책 (/_app 해시 번들 1년, /assets 1일)
│   ├── _redirects          # SPA 라우팅
│   ├── fonts/              # Freesentation woff2 (선택)
│   └── assets/
│       ├── scene_counter.png, counter_front.png   # 목업 추출 임시 에셋
│       └── sprites/        # 고객·팁 병·스테이플러 (임시)
├── src/
│   ├── data/        forms.ts, orders.ts, assets.ts
│   ├── state/       gameMachine.ts, store.ts, hooks.ts
│   ├── utils/       scoring.ts, assetLoader.ts, fallbackArt.ts, sound.ts, api.ts, rng.ts
│   └── components/  Header, CounterPanel, CopierWorkspace, StapleGauge, SettlementModal, MiniDoc, Sprite
├── scripts/         extract_mockup_assets.py         # 목업 → 임시 에셋 추출
├── docs/reference/  디자인 목업 원본
├── workers/         leaderboard.ts, wrangler.toml   # 선택: KV 기반 랭킹/공유 API
├── wrangler.toml    # Pages 설정
└── README.md
```

Vite 번들 출력 경로는 `/_app/`으로 바꿔 두었습니다. `/assets/`는 교체 가능한 이미지 에셋 전용입니다.

## 이미지 에셋 추가 가이드

모든 이미지는 **선택**입니다. 파일이 없으면 Canvas/CSS 폴백 드로잉으로 그려지며 게임은 중단되지 않습니다. 아래 경로에 파일을 넣기만 하면 자동으로 교체됩니다(코드 수정 불필요).

### 현재 들어 있는 임시 에셋 (목업에서 추출)

`docs/reference/mockup_landscape.png`(1-bit 픽셀 목업)에서 `scripts/extract_mockup_assets.py`로 잘라낸 임시 에셋이 들어 있습니다. 같은 경로에 정식 분리 에셋을 덮어쓰면 그대로 교체됩니다. 목업을 바꾼 뒤 다시 추출하려면 `python3 scripts/extract_mockup_assets.py`(Pillow 필요)를 실행합니다.

- 카운터 씬: 말풍선·고양이·유리병을 지운 배경, 카운터 앞면 전경 레이어
- 모바일용 와이드 씬: 목업 씬 전체 폭(강아지·말풍선 제거, 카운터 끝선 복원)
- 고객: 고양이(신입·인사·인턴), 강아지(팀장·회계·방문객) — 목업 캐릭터가 2종이라 6명이 나눠 씁니다
- 팁 병, 스테이플러

### 경로 규칙

| 경로 | 표시 크기(px) | 권장 원본 | 비고 |
| --- | --- | --- | --- |
| `/assets/scene_counter.png` | 428×670 | 856×1340 | 좌측 카운터 씬 배경. 카운터 상판 앞선이 위에서 386px(표시 기준) |
| `/assets/counter_front.png` | 428×285 | 856×570 | 카운터 앞면 전경(불투명). 고객 하반신을 가림. 맨 위 = 상판 앞선 |
| `/assets/scene_counter_wide.png` | 720×528 | 1440×1056 | 모바일 상단 씬. 카운터 상판 앞선이 위에서 306px |
| `/assets/counter_front_wide.png` | 720×223 | 1440×446 | 모바일 카운터 앞면 전경 |
| `/assets/bg_base.png` | 1280×720 | 2560×1440 | 스테이지 전체 바탕(패널 사이 여백에 보임). 없으면 흰 종이 도트 |
| `/assets/sprites/customer_<id>.png` | 190×230 영역에 200×242로 표시 | 380×460 투명 PNG | 상반신. **이미지 하단 = 카운터 상판 선**. `<id>`: `rookie`, `manager`, `hr`, `finance`, `intern`, `visitor` |
| `/assets/sprites/tip_jar.png` | 62×84 | 2배 | 카운터 위 팁 병 |
| `/assets/sprites/stapler.png` | 100×64 | 200×128 | 스테이플러 |
| `/assets/sprites/paper_sheet.png` | 72×52 | 144×104 | 배출구의 출력물 한 장 |
| `/assets/sprites/form_<id>.png` | 36×50 | 72×100 | 서식 트레이 썸네일. `<id>`: `draft`, `draft_memo`, `expense`, `expense_old`, `employment`, `employment_en`, `official`, `label` |

- 씬 안의 배치 좌표(카운터 선, 고객·팁 병·말풍선·대기열 위치)는 `src/data/sceneLayouts.ts`의 `DESKTOP_SCENE` / `MOBILE_SCENE`에 있습니다. 새 씬 이미지의 카운터 높이가 다르면 이 값만 맞추면 됩니다.
- 고객 스프라이트는 표정 1장을 공용으로 씁니다. 표정 변화는 말풍선 옆 기호(♪ … !!)와 흔들림으로 표시합니다.
- 에셋 목록은 `src/data/assets.ts`, 로더는 `src/utils/assetLoader.ts`에 있습니다.

### 서체

회사 서체 Freesentation은 `public/fonts/Freesentation-Regular.woff2`, `-Bold.woff2`, `-Black.woff2`를 넣으면 적용됩니다. 시스템에 설치된 경우 `local()`로 먼저 찾습니다. 없으면 Pretendard → 시스템 서체로 폴백합니다.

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
