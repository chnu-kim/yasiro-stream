---
name: games-edit
description: yasiro-stream /games의 운영 D1 게임 기록을 터미널에서 추가·수정할 때 쓴다. "X는 Y야"(다른 게임으로 합치기), "이 게임 추가해 줘", "정복으로 바꿔 줘", "이 영상은 Z 게임이야", 숨기기·되살리기 요청이 모두 해당한다. 스키마 변경은 d1-migration을 쓴다.
---

# /games 기록 고치기 (운영 D1)

`pnpm games:edit`가 운영 D1을 로컬에 받아 사이트의 저장 로직(`src/lib/games/repo.ts`)을 그대로 돌리고, 실행된 쓰기 문장만 운영에 적용한다. 그래서 낙관적 잠금과 변경 기록(수정자 "관리자")이 사이트에서 저장한 것과 똑같이 남는다. SQL을 손으로 쓰지 않는다.

## 준비

- 키: `CHZZK_CLIENT_ID`·`CHZZK_CLIENT_SECRET`(검색), `ADMIN_CHANNEL_IDS`(수정자). 환경 변수가 먼저, 없으면 `.dev.vars`. 값은 출력하지 않는다.
  - Mac·Linux: 1Password `chzzk-local-dev`를 `.dev.vars`로 마운트한 레포 루트에서 `pnpm -s games:edit …`.
  - Windows(마운트 미지원): `powershell -NoProfile -ExecutionPolicy Bypass -File work/tools/secrets/with-secrets.ps1 pnpm -s games:edit …`. 잠근 파일이 없다고 하면 `work/tools/secrets/cache-secrets.ps1`을 한 번 돌린다(1Password 인증 창 1회). `op run`을 명령마다 쓰면 매번 인증 창이 뜨니 쓰지 않는다.
- `ADMIN_CHANNEL_IDS`가 1Password 환경에 없으면 사용자에게 1Password 환경에 추가해 달라고 한다. 관리자 채널 ID를 코드·커밋·스킬 문서에 적지 않는다(채널 주소로 실명이 드러난다).

먼저 `docs/agent/games.md`를 읽는다(규칙·배포 순서. 2026-12-28 CLAUDE.md에서 옮김).

## 절차

1. 대상 찾기: `pnpm -s games:edit --find "키워드"` (숨긴 게임 포함, 다시보기 수·하이라이트 수·version 표시). 이름이 비슷한 항목을 모두 확인한다.
   - 다시보기 목록·하이라이트 보기: `pnpm -s games:edit --vods <id>` (날짜·제목·URL·하이라이트 시작, 없으면 null)
2. 판단이 갈리면 묻는다(아래 기준). 명확하면 바로 진행한다.
3. 작업 파일을 scratchpad에 JSON 배열로 쓴다(형식 아래).
4. 미리보기: `pnpm -s games:edit <ops.json>` → 바뀔 내용 요약을 사용자 요청과 대조한다. `주의:` 줄이 있으면 처리하고 다시 미리보기한다(특히 다시보기를 넣었는데 마지막 플레이보다 늦다는 줄 → 같은 작업에 `lastPlayed`를 넣는다. 마지막 플레이는 다시보기로 계산되지 않는다).
5. 적용: `pnpm -s games:edit <ops.json> --apply`. 운영 DB를 바꾸므로 사용자가 이번 요청에서 그 변경을 지시한 경우에만 실행한다. 스크립트가 변경 기록 id가 모두 들어갔는지 확인한다.
6. 결과를 `--find`로 다시 보고 사용자에게 알린다.

적용 중 "변경 기록 N건 중 M건만" 실패가 나면 그사이 사이트에서 같은 게임을 고친 것이다. 일부 작업은 이미 들어갔을 수 있으니 `--find`로 상태를 보고 남은 작업만 다시 만든다.

## 작업 형식 (`src/lib/games/ops.ts`)

```json
[
  { "op": "add", "input": { "name": "파피 플레이타임 - 챕터 5", "originalTitle": "Poppy Playtime - Chapter 5", "categoryId": "…", "posterUrl": "https://…pstatic.net/…", "firstPlayed": "2026-02-19", "status": "unknown", "vods": [{ "title": "…", "url": "https://www.youtube.com/watch?v=…", "date": "2026-02-19" }] } },
  { "op": "update", "id": "윷놀이", "patch": { "firstPlayed": "2026-02-16", "status": "clear", "name": "…", "originalTitle": null, "category": { "categoryId": "…", "posterUrl": null } } },
  { "op": "update", "id": "mimic-logic", "patch": { "posterUrl": "https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/…/library_600x900.jpg" } },
  { "op": "move-vods", "from": "증바람", "to": "league-of-legends", "hideFrom": true },
  { "op": "move-vods", "from": "윷놀이", "to": "netmarble-yutgame", "dates": ["2025-10-07"] },
  { "op": "move-vods", "from": "a", "to": "b", "urls": ["https://youtu.be/…"] },
  { "op": "hide", "id": "…" },
  { "op": "unhide", "id": "…" },
  { "op": "highlight", "id": "…", "url": "https://youtu.be/…", "start": "1:23:45" },
  { "op": "highlight", "id": "…", "url": "…", "start": null }
]
```

- `update.patch`: 키 없음 = 그대로, `null` = 비우기. `vods`를 주면 전체 교체.
- `update.patch.posterUrl`: 포스터만 바꾼다(카테고리 없는 게임에 Steam 라이브러리 캡슐 붙이기 등). `null`은 포스터만 지우고 categoryId는 남긴다. `category`와 같이 주면 posterUrl이 이긴다. 호스트는 `isPosterUrl`(pstatic.net 또는 `shared.akamai.steamstatic.com`·`cdn.cloudflare.steamstatic.com`)만. 요약은 "포스터 바뀜". 치지직 카테고리가 있는 게임은 카테고리 포스터를 그대로 둔다: 코드는 막지 않으므로, 미리보기에 `주의: <id>는 치지직 카테고리(…)가 있어요.` 줄(뒤는 "카테고리 포스터를 덮어써요" 또는 "--apply 전에 확인해 주세요")이 보이면 그 작업을 빼고 다시 미리보기한 뒤 `--apply`한다.
- Steam 포스터를 운영에 처음 넣을 때는 Steam 호스트를 허용하는 코드가 배포된 뒤에, 그 코드가 머지된 체크아웃에서 실행한다(옛 코드는 그 게임의 수정·export를 거부한다. docs/agent/games.md 포스터 항목).
- `move-vods`: `dates`·`urls`가 없으면 전부 옮긴다. 대상에 이미 있는 영상은 중복으로 넣지 않는다. `hideFrom`이면 원래 게임을 숨긴다.
- `highlight`: 그 게임의 다시보기 중 URL(형식 무관, 같은 영상 ID)이 같은 한 편의 하이라이트 시작 시각을 넣거나(`"1:23:45"`·`"83:20"`·`"45"`·`"1h23m45s"`·초 숫자) 지운다(`null`). 24시간 미만. 요약은 '하이라이트 바뀜'. /awards 대결 카드가 이 시각부터 재생한다.
- `update.patch.lastPlayed`·`add.input.lastPlayed`: 마지막 플레이 `"YYYY-MM-DD"` | `null`(patch만. 지우면 첫 플레이로 대신한다). **마지막 플레이의 정본이다**(#60): 다시보기 날짜로 계산하지 않으므로, 다시보기를 넣을 때(`add`·`update.patch.vods`·`move-vods`) 그 날이 지금 마지막 플레이보다 늦으면 같은 작업의 patch에 `lastPlayed`도 함께 넣는다. 빠뜨리면 미리보기에 `주의: <id> 다시보기 날짜(…)가 마지막 플레이(…)보다 늦어요. lastPlayed도 바꿀지 확인해 주세요.` 줄이 붙는다(자동으로 바꾸지 않는다. move-vods는 이어서 대상 게임에 `update` `lastPlayed`를 넣는다). `add`에서 비우면 첫 플레이 날짜로 저장한다. 첫 플레이보다 이르면 검증 실패. 요약은 "마지막 플레이 바뀜". `--find` 출력의 `last_played`가 저장값이다. **원격에 0014(`games.last_played`)가 적용되기 전에는 이 코드의 `games:edit`를 쓰지 않는다**(운영 사본을 올리다 실패하거나 원격 UPDATE가 "no such column"으로 실패한다).
- `update.patch.vods`·`add.input.vods`의 `highlightStart`는 초 정수. `patch.vods`는 전체 교체라 빠뜨린 하이라이트는 지워진다. 하이라이트만 바꿀 때는 `highlight` op를 쓴다. `move-vods`는 하이라이트를 그대로 옮긴다.
- 하나라도 실패하면 거기서 멈추고 운영에는 아무것도 적용하지 않는다.
- 추가할 때 카테고리는 `pnpm -s games:edit --search "한국어 검색어"`로 확인한다(영문 검색은 결과가 없다). `categoryId`와 `posterImageUrl`을 그대로 쓴다. 치지직에 없으면 둘 다 빼고 표본 라벨로 둔다.

## 판단 기준

- 서버·모드·이벤트가 붙은 이름(예: "혁명! PD몬스터 서버" → 마인크래프트, 증바람 → 리그 오브 레전드): 원래 게임으로 `move-vods` + `hideFrom`.
- 챕터·시리즈 작품(파피 플레이타임 챕터 N 등): 따로 둔다. 기존 항목이 챕터별이면 새 챕터도 별도 항목으로, 이름은 기존 형식("파피 플레이타임 - 챕터 N")에 맞춘다.
- 영상 일부만 다른 게임이면 `dates`/`urls`로 그 영상만 옮긴다. 옮긴 뒤 원래 게임의 첫 플레이가 남은 영상보다 이르면 사용자에게 확인하고 `update`로 맞춘다.
- 종겜룰렛(데이) 영상은 실제 플레이한 게임에 넣는다. 게임이 아닌 항목(저챗, 룰렛 자체, 갈틱폰 등)은 넣지 않는다.
- 다시보기는 유튜브만. `firstPlayed`·정복 여부를 추측하지 않는다. 모르면 `null`·`unknown`.
- 하이라이트 시각은 사용자가 준 값만 넣는다. 추측하지 않는다. 시각을 고르는 일(후보 뽑기·결과 페이지·ops 만들기)은 `highlight-pick` 스킬이 맡고, 거기서 사용자가 확정한 ops를 여기서 미리보기·적용한다.
- 숨김은 되돌릴 수 있다. 사용자가 "삭제"라고 해도 `hide`로 한다.
