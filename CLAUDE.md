# yasiro-stream

치지직 스트리머 야시로의 비공식 팬사이트. 팬사이트 대회 출품으로 시작했고, 대회가 끝난 2026-11부터 사용자가 운영하는 팬사이트다. 페이지들이 디자인 토큰과 Nav를 공유한다.

- 프로덕션: https://yasiro.stream · 레포: `chnu-kim/yasiro-stream`(2026-11 `yasiro-contest`에서 개명, 옛 주소는 GitHub가 넘겨 준다)
- 스택: Next.js 16.4.6 (App Router) · React 19 · TypeScript · pnpm · vitest
- 배포: Cloudflare Workers (`@opennextjs/cloudflare`) + D1

## 일하는 방식 (먼저 읽기)

규칙을 글로만 두었더니 일하는 순간에 걸리지 않아 같은 실패가 되풀이됐다(2026-12-28 하네스 재구축). 그래서 절차는 스킬로, 확인은 hook으로 건다.

- 화면 한국어 문구 → `screen-copy` 스킬. 내 문장을 먼저 내지 않는다. 한국어 서비스의 실제 원문과 그 이유를 조사해 보여 주고, 고른 말투로만 쓴다.
- 화면·연출·디자인 → `design-decision` 스킬. 직접 본 레퍼런스와 그 이유 → 실제 화면 위 시안 2~3개 + 대조군 → 비교 페이지 → 사용자 판정. 두 번 거절이면 멈춤.
- 조사·레퍼런스·에이전트 조사 결과 → `research-verify` 스킬. 사례마다 무엇 + 그 서비스가 왜 그렇게 했는지 밝힌 근거. 부족하면 추가 조사하고, 추론으로 채우지 않는다. 인용은 원문을 대조한 것만 쓴다.
- 어워즈 코드 → 먼저 `docs/agent/awards.md`. /games 코드·운영 기록 → 먼저 `docs/agent/games.md`. 안 읽고 고치면 hook이 막는다.

## Next.js 16 주의

훈련 데이터와 다른 breaking change가 있다. Next.js API를 쓰기 전에 `node_modules/next/dist/docs/`의 해당 문서를 먼저 읽는다.

## 명령

```bash
pnpm dev            # UI 개발. D1 바인딩 없음 → 세션 null, API 실패 (D1이 필요하면 pnpm preview)
pnpm test           # vitest run
pnpm lint
pnpm typecheck      # next typegen && tsc --noEmit
pnpm test:coverage  # 100% threshold 대상: src/lib/games/**, awards/**, chzzk-category, session, auth-routes, chzzk-auth, hero-morph, page-transition, css-keyframes, json, json-body, api-client (정본은 vitest.config.ts thresholds). 미달하면 exit 1
pnpm games:seed <input.json>   # 게임 JSON → migrations/0008 형태 시드 SQL (기존 파일은 --force 없이는 거부. 원격 적용 후엔 다시 만들지 않는다)
pnpm -s games:export [--local|--remote] [--hidden] [--out file]  # D1 → games.json 형식 백업. stdout으로 받을 땐 `-s`(pnpm 배너 제거) 또는 --out. --remote는 사람이 실행. 기본은 보이는 게임만, --hidden은 숨긴 게임만(전체 백업은 두 번). 변경 기록은 담지 않는다
pnpm -s games:edit --find <키워드> | --search <검색어> | <ops.json> [--apply]  # 운영 D1 게임 기록 고치기. 절차는 games-edit 스킬
pnpm preview        # Workers 런타임으로 로컬 미리보기
pnpm shots [url] [경로...]  # 페이지 × 라이트/다크 × 1280/390 전체 스크린샷 → screenshots/index.html
pnpm run deploy     # 수동 배포. `pnpm deploy`는 pnpm 예약어라 동작 안 함
pnpm wrangler tail  # 운영 Worker 실시간 로그. 일반 터미널에서 실행한다(TTY가 아닌 셸·Claude Code `!`에서는 출력이 잡히지 않는다)
```

PR마다 GitHub Actions `ci.yml`이 `pnpm lint --max-warnings 0` → `pnpm typecheck`(`next typegen && tsc --noEmit`) → `pnpm test:coverage` → `pnpm build:worker`를 돌린다. main에 push하면 `deploy.yml`이 같은 `ci.yml`을 먼저 부르고, 통과하면 `pnpm run deploy`를 실행한다(배포는 `deploy-production` 그룹으로 하나씩). 검사 하나라도 깨지면 배포되지 않으니 main에 바로 푸시할 때도 이 넷을 로컬에서 먼저 돌린다. 로컬 tsc가 지운 라우트(`.next/dev/types`)를 찾으면 `.next/dev/types`를 지우고 다시 돌린다.

## 구조

```
src/app/
  layout.tsx            세션 조회(D1) + Nav + 테마 초기화 스크립트 + 기본 메타데이터(siteDefaults). force-dynamic
  sitemap.ts, robots.ts 검색엔진용. 페이지 목록은 src/lib/seo.ts SITE_PAGES
  page.tsx              홈(/) — 히어로(상반신 크롭), 최근 탐험 띠(D1 games, lib/games/home.ts), 더 둘러보기 카드·채널 링크
  about/                소개 — 고정 그림판 + 챕터 도감(Dossier: 소개·프로필·취향·팬네임·찾아가기(채널), 목록은 chapters.ts), 탐험 기록 숫자
  games/                플레이한 게임. page=서버(D1 읽기·관리자 판별), GamesBoard·GameCard·DiaryList·GameDetailDialog·Poster·useChapterSpy(공개) +
                        관리자 UI: AdminBar·GameEditForm·CategoryPicker·AddGameFlow·DialogFrame·Toast, adminApi(fetch 래퍼)·drafts(localStorage)
  awards/               2026 야시로 게임 어워즈(이상형 월드컵, 관리자 전용). 화면·무대·오프닝·결과·순위의 상세 설명은 `docs/agent/awards.md`. 고치기 전에 읽는다
  auth/{login,callback,logout}/route.ts   치지직 OAuth (login?next=<경로>는 oauth_next 쿠키로 복귀). 로직은 src/lib/auth-routes.ts
  api/games/            관리자 API (route·[id]·[id]/hidden·[id]/changes·categories·youtube). 핸들러는 얇게, 로직은 src/lib/games/api.ts
  api/awards/           어워즈 API (draw·submit·rankings·poster(3D 무대용 치지직 포스터 중계), 관리자 전용: AWARDS_PUBLIC). 핸들러는 얇게, 로직은 src/lib/awards/api.ts(repo·token·keys·limit·rankings)
src/components/         Nav, SkipLink, ClearStamp, HeroFigure·NavigatedFlag(페이지 전환) (공유)
scripts/games-{seed,export,edit}.ts   pnpm games:seed / games:export / games:edit 진입점 (얇게. 로직은 src/lib/games/seed.ts, ops.ts)
src/lib/                순수 로직 + *.test.ts (session, auth-routes, http, json(isRecord 객체 판별), json-body(요청 본문 읽기·크기 상한, games·awards 공용), api-client(클라이언트 fetch 래퍼 callApi, fetch 주입), chzzk-auth, page-transition·hero-morph(페이지 전환), css-keyframes(모듈 keyframe 검사), chzzk-category(검색·slugify만), games/{schema,query,labels,rows,repo,admin,diff,patch,client,api,seed,youtube-meta,home,media,timecode,played}, awards/{entries,options,orbit,draw,tournament,flow,labels,verify,media,rng,keys,token,limit,repo,rankings,client,api,resume,hold,brightness,preload,result})
migrations/             D1 마이그레이션 (wrangler 관리)
_design/                원본 디자인 핸드오프 (gitignored)
```

## 검색·공유 (SEO)

- 정본은 `src/lib/seo.ts`: 홈 제목·설명(야시로·치지직·버튜버·버츄얼, '비공식' 명시), `pageMetadata`, `SITE_PAGES`(sitemap), 홈 JSON-LD(`siteJsonLd`: WebSite + 야시로 Person, 공식 채널 sameAs).
- 공개 페이지는 `export const metadata = pageMetadata({ path, title, description })`로 쓴다. 하위 metadata는 openGraph·twitter를 통째로 덮어써서(얕은 병합) 제목만 두면 공유 미리보기가 레이아웃 값으로 남는다. 제목 뒤 " | 야시로 팬사이트"는 레이아웃 template이 붙인다.
- 새 페이지는 `SITE_PAGES`에도 넣는다. 공유 이미지는 `public/og.png`(1200×630, 미리보기 호환을 위해 PNG 유지). 캐릭터 그림은 `ArtImage`(`<picture>` AVIF → WebP, `public/art/v1/{이름}-{폭}.{avif,webp}`, 표시 폭에 맞춰 미리 변환)로 넣는다. `next/image`는 `unoptimized`라 원본 PNG를 그대로 보내므로 쓰지 않는다. `/art/*`는 `public/_headers`로 1년 immutable 캐시라 그림을 고치면 `v2` 폴더로 올린다.
- 검색엔진 소유 확인: 네이버 서치어드바이저는 `siteDefaults`의 `other['naver-site-verification']`, 구글 서치 콘솔은 메타 태그 없이 등록돼 있다. sitemap은 두 곳에 `https://yasiro.stream/sitemap.xml`로 제출한다.

## 페이지 규칙

- 새 페이지는 `src/app/<name>/page.tsx` + `page.module.css`로 만든다.
- 홈(`/`)은 히어로(상자 없이 크게 세운 일러스트, 아래는 바탕에 스며드는 mask) → FIELD LOG 최근 탐험(큰 썸네일 1장 + 기록 줄 3개) → ARCHIVE 더 둘러보기(꿀붕이 카드 2장, 게임 카드에 기록 수 기입란) → 푸터(채널 링크) 순서다. 최근 탐험은 `buildHomeData`(마지막 플레이 최신순 = /games 최근 플레이순, 2026-11 첫 플레이순에서 바꿈. 날짜는 마지막 플레이, 다시보기 있는 게임만, 같은 최근 영상은 하나만, 번호는 /games와 같음)가 고른다. 큰 썸네일(`featured`)은 그중 제목이 그 게임 하나만 가리키는 다시보기(`namedYoutubeVod(…, { latest: true })`, 아래 /games 현장 사진 규칙)가 있는 가장 최근 게임이고, 그런 영상 중 가장 최근 것을 썸네일·링크로 쓴다. 그래서 더 최근 게임이 기록 줄(`rows`, 가장 최근 영상 `lastYoutubeVod` 링크)로 먼저 올 수 있다. 대표 칸이 없거나 D1을 못 읽으면(`pnpm dev`) 섹션을 숨긴다. 썸네일은 유튜브 `hqdefault`를 `<img>`로 16:9에 잘라 쓰고, 위에 칩을 얹지 않는다.
- /about은 왼쪽 고정 그림판(전신 + 키 눈금자 + 장비 콜아웃, 스크롤하면 얼굴 1.9배에서 전신으로 물러남)과 오른쪽 챕터다. 2단은 폭 1024px 이상·높이 641px 이상일 때만이고(CSS 미디어쿼리와 `Dossier.tsx` `DESKTOP`이 같은 조건), 그 밖에서는 소개 → 그림판 → 챕터 한 줄 흐름이다. 도장은 이름 글자 끝에 붙인다. 챕터는 '현장 기록지' 한 가지 문법(위 굵은 선 1개 + 행 사이 가는 선 + 작은 라벨 위 큰 값)으로 맞추고 상자·칩·타일을 쓰지 않는다. 콜아웃 순차 연출은 페이지에서 한 번만 돈다(되감은 뒤에는 즉시 표시). 취향은 오려 붙인 스티커 그림(`TasteSticker`, 흰 칼선 + 기울기)을, 팬네임은 꿀붕이 그림 스티커를 쓴다.
- 홈에는 야시로 얼굴을 히어로 그림과 대표 썸네일 1장으로만 둔다(반복하면 소재를 돌려 쓴 페이지로 읽힌다). 키는 /about 키 측정판이 맡는다.
- 공유 레이어는 `globals.css`의 토큰·keyframe과 `src/components/`뿐. `globals.css`에 유틸리티 클래스를 넣지 않는다.
- 새 페이지를 추가하면 `Nav.tsx`의 `LINKS`(데스크톱·모바일 공용), '더 둘러보기' 카드(푸터는 채널 링크뿐이라 `SiteFooter`·`src/lib/channels.ts`가 맡고 페이지 목록은 없다), `src/lib/seo.ts`의 `SITE_PAGES`에 넣는다.
- 없앤 페이지는 `next.config.ts` `redirects`로 홈에 308을 건다(`/to-yasiro` 방명록, 2026-11 제거).
- 디자인 변경은 `pnpm shots`로 찍은 스크린샷을 직접 보고 확인한 뒤 사용자에게 보여 준다. 축소된 브라우저 화면만 보고 판단하지 않는다.
- 검증·계산 로직은 `src/lib/`에 순수 함수로 빼고 테스트를 붙인다. 컴포넌트와 Route Handler는 얇게 유지한다.

## 스타일

- hover·transition·animation·blend-mode 같은 효과는 CSS Module에, layout·spacing·color 같은 정적 스타일은 inline style로 쓴다.
- 토큰은 `globals.css`가 정본이다(색·type `--fs-*`·간격 `--space-*`·shadow·z-index·motion). 다크 값은 `[data-theme="dark"]`에서 덮어쓴다. `prefers-reduced-motion`은 globals에서 일괄 처리한다.
- keyframe: globals에는 페이지 전환용 `vt*` keyframe만 있다. 모듈 애니메이션은 모듈 안에 `@keyframes`를 둔다. **CSS Module 안에서 globals의 keyframe 이름을 쓰지 않는다**: Modules가 `animation` 이름을 해시해(`page-module__…__fadeUp`) 없는 키프레임을 가리키고, 애니메이션이 조용히 재생되지 않는다. 모듈 안에 `@keyframes`를 두거나(홈 `heroIn`, /games `countUp`·`stampIn`) globals에 클래스 없이 둘 수 있는 곳(전환 pseudo)에서만 쓴다. 같은 이유로 `view-transition-name`도 모듈에 쓰지 않는다(아래 '페이지 전환'). `src/lib/css-keyframes.test.ts`가 모든 `*.module.css`에서 참조했지만 정의하지 않은 keyframe을 잡는다
- 폰트는 `layout.tsx`의 Google Fonts `<link>` 한 줄로 로드한다. 현재 로드되는 폰트는 Gaegu, Fredoka(500–700), Noto Sans KR, Jua, Cinzel(600·700), Nanum Myeongjo(400·800). 한국어 subset 문제 때문에 `next/font`는 쓰지 않는다. 새 폰트는 같은 URL에 추가하고, URL에 없는 폰트를 코드에 쓰지 않는다(조용히 폴백된다).
  - Jua(`var(--font-display)`): 제목·로고·큰 값 / Noto Sans KR: 본문·UI / Fredoka(`var(--font-num)`): 영문 라벨과 숫자(한글 글리프 없음)
  - Jua는 굵기가 400 하나뿐이다. `--font-display`를 쓰는 곳은 `font-weight: 400`으로 두고 600·700을 주지 않는다(가짜 볼드가 합성된다). 2026-11 Noto Serif KR에서 바꿨다
  - /awards 전용: 시상식 제목·자막은 Nanum Myeongjo 800, 대결 카드 명판·오프닝 이름 판은 400(2026-11 사용자 결정, 큰 제목에는 획 대비가 있는 명조가 의전에 맞다), 위쪽 영문 줄은 Cinzel. 명조의 가는 획이 금박 그라디언트·그림자에 묻히지 않게 금박 끝단을 밝게, 그림자는 옅게 둔다
  - Gaegu: /about 장비 콜아웃만. `letter-spacing: 0`, 18px 이상
  - Cinzel: /awards 영문 의전 라벨(`CEREMONY_EYEBROW`, `JUDGE_SEAT_LABEL`, `CATEGORY_CARD`, `NOMINEES`, `AND THE WINNER IS…`, `RANKING`, `DIVISION_AWARD`, VS·순위 번호)만. 대문자 세리프, 한글 글리프 없음
- 컨셉은 "호기심 많은 탐험가". 탐험가 느낌은 캐릭터 장비(고글·쌍안경·지도 두루마리·파우치·부츠)와 현장 기록(기록 카드, 콜아웃, 눈금자, 스탬프, 테이프)으로 낸다. 지도 모티프(점선 경로·웨이포인트)는 지금 쓰지 않는다(2026-11 홈 개편 때 "다음 목적지" 경로를 뺐다). 다시 쓰면 사이트 전체에서 한 곳만. 장식은 화면당 스탬프 1개, 테이프 4개 이하.
- 색: 작은 앰버 텍스트는 `--accent-text`, 주 버튼은 `--btn-primary-*`, `--accent`·`--brass`·`--eye`는 텍스트에 쓰지 않는다(AA 미달).
- 공유 컴포넌트(`src/components/`): Button, SectionLabel, StitchRule, TapeStrip, RoundStamp, HeightRuler, ChannelGlyph, KkulMark(Nav 로고·파비콘과 같은 꿀붕이 그림, 컬러), PawMark(꿀붕이 발자국 장식), icons. 장식 SVG는 `aria-hidden`.
- 고정 버튼은 페이지당 1개. Nav의 "치지직" pill은 채널 링크다. 방송 상태를 조회하지 않으므로 LIVE로 표기하지 않는다.
- 캐릭터·꿀붕이 PNG는 투명 배경이라 블렌드 없이 올린다. 캐릭터 패널은 `--tile`(라이트 `#EAE0D0`, 다크 `--surface`).
- 강조 배지·구분선의 작은 사각 도트는 `borderRadius: 1`이 의도된 값이다.
- 원형 도장은 사이트 전체 1개(`RoundStamp`, /about)가 원칙이다. 예외: 게임 정복 도장(`ClearStamp`, /games 카드·상세의 `clear` 게임). 정복한 게임마다 찍히는 데이터 표시라 개수 제한을 두지 않는다. 모양은 RoundStamp와 같은 계열의 원형 탐험 도장(이중 링, 위 호 `EXPEDITION CLEAR`, 가운데 `정복`, 아래 호 `★ NO.{번호} ★`)이고, 바탕 원판 없이 잉크만 굵게 찍고, SVG 필터로 잉크 번짐·빠짐을 낸다(필터 id는 도장마다 `useId`). 크기는 어디서나 포스터 폭의 36%(표본 카드 위쪽 자리는 32%). 색은 `--stamp`(라이트·다크 같은 인주색 #D2452E, 포스터 그림 위라 테마와 무관). 빨간 포스터에서 덜 읽히더라도 종이색 테두리·바탕은 스티커처럼 지저분해 보여 넣지 않는다.

## 페이지 전환

사이트 안 링크(`PAGE_TRANSITION` = `['page']` 타입, Nav·Button·홈 카드)로 옮길 때만 움직인다. 뒤로·앞으로 가기·필터·첫 로드는 바로 바뀐다. 정본은 `template.tsx`(본문 `page-out`/`page-in`), `globals.css` '페이지 전환' 절, `src/lib/{page-transition,hero-morph}.ts`(100% 커버리지 강제).

- **캐릭터 이동(홈 히어로 ↔ /about 그림판)**: `HeroFigure side="home|about"`가 상자(`data-hero-figure`, 안에 `<img>`)에 같은 이름 `yasiro-figure`를 붙인다. 짝이 지어지면 `onShare` → `runHeroMorph`가 UA 모핑을 걷어 내고, 두 원화(yasiro1·yasiro4)가 얼굴 위치·크기까지 같은 구도인 점을 이용해 이미지 상자끼리 맞춰 두 그림을 함께 날린다(0.72초). 새 그림을 다 덮은 뒤 옛 그림을 지운다(동시에 반투명하면 바탕이 비친다). 교차 시점은 도착 쪽별 `HERO_MORPH.opacity`(홈으로 갈 때는 일찍: 홈 히어로는 아래가 바탕에 스며드는 그림이라 늦게 바꾸면 끝에 한꺼번에 흐려진다). 짝이 지어지면 새 페이지의 모든 등장(`::view-transition-new`)을 `enterShift`(60ms)만큼 늦춘다. 원화를 바꾸면 이 전제(같은 구도)를 다시 확인한다. 두 그림은 `decoding="sync"`(모션 줄이기에서 전환이 곧바로 끝나면 비동기 디코딩 동안 1~3프레임 비었다).
- **전환 레이어**: 본문 덩어리에서 떼어 따로 움직일 요소에 `{...vtTarget(name, layer, step)}`를 붙인다. `globals.css`의 `html:active-view-transition-type(page) [data-vt]`가 이동 중에만 `view-transition-name: var(--vt)`·`view-transition-class: var(--vt-class)`를 붙인다(CSS Modules가 이름을 해시하지 않게 변수로 넘긴다). 레이어: `rise`(제목·문구가 step 0~3 순서로 60ms 간격 등장), `band`(/about 띠: 들어올 때 쓸며 그려지고 떠날 때는 본문과 함께 흐려짐. 접히며 사라지게 했더니 다음 페이지 위에 띠만 남아 거슬렸다), `label`(눈금자·장비 라벨), `stamp`(도장: 도착 즈음 찍힘). **떼어 낸 층의 퇴장은 `page-out`(`--dur-fast`)보다 길게 두지 않는다.** 떼어 낸 요소가 다른 요소 밖으로 삐져나오면(띠는 무대 위로 10%) 스냅샷에는 조상의 자르기가 빠지므로 자르는 틀로 감싼다(`.bandClip`).
- **층(z-index)**: 바탕(root) < 띠 < 본문·`rise` < 캐릭터 < 라벨·도장 < Nav(`site-nav`) < Nav 표시(`nav-mark`, 현재 메뉴 아래 마름모가 새 메뉴로 미끄러짐). 본문 스냅샷이 투명해야 띠가 비치므로 **페이지 최상위 요소에 바탕색을 칠하지 않는다**(바탕은 body).
- 홈 히어로의 첫 로드 진입(`heroIn`)은 `html:not([data-navigated])`에서만 돈다(`NavigatedFlag`가 사이트 안 첫 이동 때 붙임). 이동해 들어올 때는 전환 레이어가 등장을 맡는다.
- `layout.tsx` `<html data-scroll-behavior="smooth">`: globals의 smooth 스크롤은 앵커용이고, 페이지를 옮길 때는 Next가 끄고 바로 맨 위로 간다(없으면 전환 중 화면이 미끄러지고 캐릭터 착지 자리가 어긋난다).
- 모션 줄이기: 전환 애니메이션을 모두 끄고 `::view-transition-old(*)`를 숨긴다(전환이 몇 프레임 유지되는 동안 옛·새 화면이 겹쳐 보였다).
- 확인: 깜빡임은 1프레임짜리라 축소 스크린샷·25fps 녹화로는 놓친다. CDP `Page.startScreencast`로 렌더된 프레임을 모두 받아 마지막 프레임과의 차이가 0으로 단조 수렴하는지 본다(되돌아가면 번쩍임). 부하가 높으면(load 10↑) 프레임이 빠져 끝에서 튄 것처럼 보이니 다시 찍는다.

## 테마

`localStorage['yasiro-theme']` → `<html data-theme>`. `layout.tsx`의 inline script가 hydration 전에 설정한다. 테마별 아이콘은 두 개를 모두 렌더링하고 `:global([data-theme="dark"])` CSS로 전환한다. React state로 바꾸면 hydration 불일치가 난다.

## 모바일 드롭다운

외부 클릭 닫기는 `document.addEventListener('click')`로 구현하지 않는다. 모바일 tap에서 React onClick보다 먼저 실행돼 열리자마자 닫히는 버그가 있었다(#26). 메뉴가 열렸을 때만 투명 backdrop(`position: fixed; inset: 0`, 메뉴보다 z-index 한 단계 아래)을 렌더링하고 `onClick`으로 닫는다.

## Cloudflare / D1

- Worker `yasiro-contest`(레포 개명과 무관하게 그대로 둔다. 바꾸면 새 Worker가 생겨 secret·도메인을 옮겨야 한다) · Account `fc7323801136ae087db0b88ab4d07b53` · 도메인 `yasiro.stream`, `www.yasiro.stream`
- D1 `yasiro-db` (`69020930-766c-423b-8cbd-85d62eee3e02`) → `env.DB`. 타입은 `src/types/cloudflare.d.ts`
- 접근: `const { env } = await getCloudflareContext({ async: true })` (`@opennextjs/cloudflare`)
- 테이블: `auth_sessions`(0009, 아래 '세션'), `games`, `game_vods`, `game_changes`(0007, 시드 0008), `award_runs`·`award_tally`·`award_limits`(0013, 아래 '어워즈 집계'), `game_vods.highlight_start`(0012, 다시보기별 하이라이트 시작 초, NULL = 없음), `games.last_played`(0014, 마지막 플레이의 정본, NULL = 첫 플레이로 대신), `award_picks`(0015, 어워즈 선정 부문(비명·웃음·욕·가장 많이 한 게임·한 방송 최장 플레이) 후보 넷과 숫자. 수상작은 score 최대·같으면 공동으로 코드가 계산. score는 비명·웃음·욕 = 시간당 횟수, 가장 많이 한 게임 = 그 게임을 한 방송 날 수(0016, hours에 시간 합), 한 방송 최장 = 시간. 숫자 줄 「평균의 N배」의 평균은 `award_pick_means`(0017, 부문당 한 값, 배수는 코드가 score/mean). 발표 화면은 `/awards/picks`(`picks/PicksShow`, 로직 `src/lib/awards/picks.ts`) 숫자는 git 밖 `work/selection` 집계 산출물 `gen_award_picks.js`로 만들고, 고칠 때는 새 마이그레이션으로 덮어쓴다). 레거시 `guestbook`(0002, 방명록 제거 #38)·`sessions`(0001)는 0011로 DROP했다(2026-11-20 원격 적용, 방명록 1건은 로컬 백업 `~/Documents/project/yasiro-ops/guestbook-backup-20261120.sql`). 스키마 변경은 `d1-migration` 스킬로 한다.
- Worker secret: `CHZZK_CLIENT_ID`, `CHZZK_CLIENT_SECRET`, `CHZZK_REDIRECT_URI`, `ADMIN_CHANNEL_IDS`(쉼표 구분 관리자 채널 ID, 아래 '관리자'), `AWARDS_SECRET`(어워즈 대진 서명·제출 제한 IP 해시. `openssl rand -hex 32`. 바꾸면 발급된 대진 토큰이 모두 무효가 된다) (`printf 'v' | pnpm wrangler secret put KEY`). Route Handler에서 `process.env`로 읽는다.
- GitHub secret: `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`. 자격증명 원본은 1Password "Cloudflare R2 - yasiro-contest".
- wrangler 4.x는 Node 22 이상이 필요하다.

### Route Handler

- `NextResponse`와 `export const runtime = "edge"`를 쓰지 않는다. opennextjs 번들링에서 `Cannot read properties of undefined (reading 'default')` 에러가 난다. 네이티브 `Request`/`Response`를 쓴다.
- 인증이 필요한 API는 `src/lib/session.ts`의 `readSessionId(cookie)` → `findSession(db, id, now)`(해시로 `auth_sessions` 조회, `expires_at > now`)를 쓴다. games는 `channel_name`을 읽지 않는 `findSessionChannel`. 쓰기는 `checkSameOrigin`(`src/lib/http.ts`)을 먼저 본다. `src/lib/games/api.ts`의 쓰기 핸들러가 기준 패턴이다.
- 네이티브 `fetch`·`ctx.waitUntil`을 deps로 넘길 때는 `(i, init) => fetch(i, init)`처럼 감싼다. `deps.fetch()`로 부르면 Workers에서 Illegal invocation이 난다.
- Workers `fetch`는 `redirect`로 `"follow"`·`"manual"`만 받는다. `"error"`를 넘기면 TypeError를 던진다(로컬 Node에서는 통과해 드러나지 않는다. 2026-11 어워즈 포스터 중계가 운영에서 전부 500이었다). 리다이렉트를 막으려면 `"manual"`로 받고 3xx를 실패로 처리한다.
- `cookies()`를 쓰기 때문에 `layout.tsx`의 `export const dynamic = 'force-dynamic'`을 지우지 않는다.

### 세션

- 정본은 `src/lib/session.ts`: 세션 ID(32바이트 hex 64자), 쿠키 `__Host-session`(`Path=/; Secure; HttpOnly; SameSite=Lax`), 절대 수명 `SESSION_TTL_SECONDS`(7일. 쿠키 Max-Age와 DB `expires_at`이 같은 값, 치지직 토큰 TTL과 무관). DB에는 `SHA-256(세션 ID)`(`auth_sessions.id_hash`)만 저장하고 원본 ID는 DB·로그에 남기지 않는다.
- 로그인·로그아웃 로직은 `src/lib/auth-routes.ts`(Route Handler는 env·ctx 주입만). callback은 토큰 교환 → 사용자 조회 → 치지직 access·refresh 토큰을 `ctx.waitUntil`로 바로 폐기(best-effort, 실패해도 로그인 진행) → 기존 세션 행 삭제·만료 행 정리 → 새 세션. 치지직 토큰은 어디에도 저장하지 않는다. 로그에는 상태 코드·에러 이름만 남긴다.
- callback은 성공·실패 모두 `oauth_state`·`oauth_next`를 지운다. `CHZZK_*`가 없으면 login·callback은 500이다.
- 레거시 `session_id` 쿠키는 읽지 않는다. 로그인·로그아웃 때 `session_id` 쿠키만 지운다. 레거시 `sessions` 테이블은 0011로 DROP했다.
- **배포 순서(#37, 0009·0010 적용 완료. 기록용)**: `migrations list yasiro-db --remote`로 대기 목록이 0009(`auth_sessions` 추가)·0010(레거시 `sessions` 행 삭제) 둘뿐인지 확인 → `migrations apply --remote` → 머지한다. 0010 적용 시점에 기존 로그인은 모두 한 번 로그아웃된다.
  - 배포 확인 뒤 `SELECT count(*) FROM sessions`가 0인지 본다. 적용부터 배포 완료까지는 옛 코드가 돌고 있어 그 사이 로그인하면 토큰이 든 레거시 행이 다시 생긴다. 0이 아니면 `DELETE FROM sessions`를 한 번 더 실행한다(사람이 실행).
  - 0010은 DB에서 행만 지운다. 치지직 쪽 토큰 폐기가 아니라서 이미 복사된 토큰(옛 D1 export·백업 포함)은 만료될 때까지 유효하다. 기존 행의 토큰을 폐기할지, 만료를 기다릴지는 사람이 정한다(폐기하려면 0010 적용 전에 원격 D1에서 읽어야 한다). 옛 백업 파일은 지운다.
  - 순서가 바뀌어 0009 적용 전에 배포되면 `/auth/callback`이 500("로그인을 마치지 못했습니다", 로그 `session store error: Error`)을 낸다. 로그아웃은 쿠키만 지우고 302, 다른 페이지는 비로그인으로 정상 동작해서 장애가 로그인에서만 드러난다.
  - 롤백: 0009·0010은 테이블을 추가하고 행만 지우므로 그것만으로는 롤백을 막지 않는다. 그러나 0011(`sessions`·`guestbook` DROP) 적용 뒤에 #37 이전 코드로 롤백하면 옛 callback이 `sessions`에 INSERT하다 500이 나고, #38 이전 코드로 롤백하면 방명록이 `guestbook`을 읽다 실패한다. 그때는 해당 테이블을 다시 만드는 새 마이그레이션(0001·0002와 같은 스키마)을 먼저 적용한다. 기존 0001·0002 파일은 고치지 않는다.
- 로컬에서 로그인 상태 만들기(OAuth 불필요)는 `verify` 스킬의 '로그인 세션' 절차를 따른다. 확인 브라우저는 Chrome(localhost는 secure context라 `Secure`·`__Host-` 쿠키가 동작한다. Safari는 localhost의 Secure 쿠키를 다르게 다룰 수 있다).

## 치지직

- 야시로 채널 ID `d6e680f5b17eba0b078f978dd722c0f3`. 라이브 주소는 `https://chzzk.naver.com/live/<id>`
- 치지직 Open API 레퍼런스는 `chzzk` MCP 서버(user 범위, `~/bin/chzzk-mcp-server`)로 조회한다.

## 하네스 (`.claude/`)

- 스킬: `new-entry`(새 페이지), `verify`(PR 전 검증), `d1-migration`(스키마 변경), `games-edit`(운영 /games 기록 추가·수정. update patch에 `lastPlayed`, 원격 0014 적용 전에는 쓰지 않는다), `highlight-pick`(/awards 하이라이트 시작 시각 고르기: 치지직 클립·받아쓰기로 후보 → 결과 페이지 → 확정 값을 `games-edit`용 ops로. 도구는 스킬의 `scripts/`, 데이터·오디오·모델은 git이 무시하는 `work/`)
- 스킬(일하는 절차): `screen-copy`(화면 문구), `design-decision`(화면·연출), `research-verify`(조사·대조, 인용 대조 `scripts/check-quotes.mjs`, 조사표 검사 `scripts/table.mjs`), `wrap-up`(대화 마무리: 닫기 전에 남은 git·PR·프로그램·임시 파일·기록을 확인, `scripts/leftover.mjs`)
- hook(모두 `.claude/hooks/run.sh <이름>` → node `<이름>.mjs`. node를 못 찾으면 조용히 통과하지 않고 멈춘다. 예전 .sh hook은 jq가 없는 Windows에서 한 번도 동작하지 않았다): `guard-migrations`(기존 `migrations/*.sql` 수정 차단), `doc-guard`(어워즈·게임 코드를 `docs/agent/*.md` 안 읽고 고치면 차단), `check-route-handler`(Route Handler의 `NextResponse`·`runtime` 선언), `prompt-router`(문구·디자인·조사 요청에 거칠 스킬 알림), `screen-gate`(src/app 아래 새 화면 파일을 design-decision 스킬 없이 만들면 차단. 사용자가 "진행해"만 해도 걸리게 말이 아니라 일에 건다), `research-table`(work/**/research/*.md 조사표에 빈칸·근거 표기가 모자라면 되돌림), `reply-gate`(Stop: screen-copy 없이 낸 문구 초안, research-verify 없이 옮긴 에이전트 조사 결과, 화면 파일을 고친 뒤 그보다 나중에 찍은 화면을 보지 않은 보고를 되돌림). hook을 고치면 `node .claude/hooks/test-hooks.mjs`로 시험한다. 셸 스크립트는 `.gitattributes`로 LF 고정(CRLF면 bash가 깨진다)
- 권한: 테스트·lint·로컬 D1은 허용. 배포, 원격 D1, secret은 매번 채팅으로 확인. `git push`는 settings.json `ask`라 도구 확인 창이 뜨지만 채팅으로 따로 묻지는 않는다: 문서·하네스·태그 push와 머지된 브랜치·worktree 정리는 상시 위임(2026-12-14, 전역 CLAUDE.md·메모리 feedback-standing-delegation), 코드는 PR. 일하는 방식의 일반 규칙은 전역 `~/.claude/CLAUDE.md`

## 워크플로우

- 기능 추가·로직 변경: 브랜치 → worktree → TDD → PR → 머지. worktree의 `node_modules`를 메인 체크아웃으로 심볼릭 링크하면 `pnpm build:worker`(Turbopack)가 "points out of the filesystem root"로 실패한다. worktree에서는 `pnpm install --offline --frozen-lockfile`로 따로 설치한다.
- 문구·URL처럼 한 파일 안에서 끝나는 단순 수정: main에 바로 커밋·푸시.
- PR 생성과 push 전에 `gh auth switch --user chnu-kim`을 실행한다.
- Windows 로컬: `pnpm build:worker`는 `.open-next` pnpm 링크 Access denied로 실패하고(CI Linux는 통과) opennextjs preview는 모든 페이지가 500이다. D1이 필요한 화면은 next.config.ts에 `initOpenNextCloudflareForDev()`를 커밋하지 않고 넣어 `next dev`로 본다(커밋 전에 빠졌는지 확인).

## 게임 목록 (/games)

`docs/agent/games.md`로 옮겼다(관리자·익명 규칙 포함). /games·`src/lib/games`·`games:edit`를 다루기 전에 읽는다(hook이 안 읽고 고치면 막는다).

## 어워즈 집계 (/awards, 0013)

`docs/agent/awards.md`로 옮겼다. 어워즈 API·집계·순위를 고치기 전에 읽는다(hook이 안 읽고 고치면 막는다).
