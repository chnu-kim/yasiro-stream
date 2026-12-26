-- 어워즈 선정 부문(방송 기록으로 정하는 부문) 후보와 숫자. 월드컵 집계(0013)와 따로 둔다.
-- 부문: scream(비명)·laugh(웃음)·swear(욕) = 게임 시간당 횟수, most_played(가장 많이 한 게임) = 그해 게임 시간 합,
--       longest_stream(한 방송 최장 플레이) = 한 방송(같은 날 (1)·(2)로 나뉜 다시보기는 합침)에서 그 게임을 한 시간.
-- 후보는 부문당 넷, 한 게임은 한 부문에만(2026-12-27 결정). 수상작은 score가 가장 큰 후보이고 같으면 공동이다(코드가 계산, 열로 두지 않는다).
-- 숫자는 git 밖 산출물(work/selection: 자막·오디오 분류기·받아쓰기 집계)에서 만들었다. 고칠 때는 새 마이그레이션으로 덮어쓴다.
-- game_id에는 games 외래 키를 걸지 않는다(0013과 같음). 읽을 때 games와 JOIN해 hidden = 0인 게임만 보인다.
CREATE TABLE IF NOT EXISTS award_picks (
  year      INTEGER NOT NULL CHECK (year BETWEEN 2026 AND 2100),
  category  TEXT    NOT NULL CHECK (category IN ('scream', 'laugh', 'swear', 'most_played', 'longest_stream')),
  game_id   TEXT    NOT NULL,
  -- 후보 안 순서(score 큰 순, 1~4)
  place     INTEGER NOT NULL CHECK (place BETWEEN 1 AND 4),
  -- 순위를 매긴 값: 횟수 부문은 시간당 횟수, 시간 부문은 시간
  score     REAL    NOT NULL CHECK (score > 0),
  -- 센 게임 시간(시간 단위). 화면 숫자 "2.9시간 중 91번"의 앞쪽
  hours     REAL    NOT NULL CHECK (hours > 0),
  -- 횟수 부문의 횟수(보정 뒤 반올림). 시간 부문은 NULL
  count     INTEGER CHECK (count IS NULL OR count >= 0),
  -- longest_stream의 방송 날짜. 그 밖에는 NULL
  played_on TEXT    CHECK (played_on IS NULL OR (typeof(played_on) = 'text' AND played_on GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]')),
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  PRIMARY KEY (year, category, game_id),
  UNIQUE (year, category, place),
  CHECK ((category IN ('scream', 'laugh', 'swear')) = (count IS NOT NULL)),
  CHECK ((category = 'longest_stream') = (played_on IS NOT NULL))
);

-- 2026 후보(2026-12-27 사용자 판정: 후보 듣기 artifact c87ef171…, 겹침 배치 artifact 2179b7e9…)
INSERT OR REPLACE INTO award_picks (year, category, game_id, place, score, hours, count, played_on) VALUES
  (2026, 'scream', 'hold-your-king', 1, 40, 2.85, 114, NULL),
  (2026, 'scream', 'forgetax', 2, 30.75, 1.33, 41, NULL),
  (2026, 'scream', 'pratfall', 3, 27.54, 2.7, 74, NULL),
  (2026, 'scream', 'angvik', 4, 22.55, 3.78, 85, NULL),
  (2026, 'laugh', 'roblox', 1, 50, 2.7, 135, NULL),
  (2026, 'laugh', 'koongya-catch-mind', 2, 43.1, 1.18, 51, NULL),
  (2026, 'laugh', '데코레이트-데코레이션', 3, 42.86, 3.03, 130, NULL),
  (2026, 'laugh', '걸스-피싱', 4, 39.43, 2.33, 92, NULL),
  (2026, 'swear', 'trees-hate-you', 1, 27.43, 2.92, 80, NULL),
  (2026, 'swear', 'netmarble-yutgame', 2, 26.76, 2.32, 62, NULL),
  (2026, 'swear', 'agreeee', 3, 26.32, 1.9, 50, NULL),
  (2026, 'swear', 'someday-youll-get-there', 4, 26.25, 5.63, 148, NULL),
  (2026, 'longest_stream', 'maplestory', 1, 13.02, 13.02, NULL, '2026-12-17'),
  (2026, 'longest_stream', 'annihilated', 2, 9.23, 9.23, NULL, '2026-11-19'),
  (2026, 'longest_stream', 'stellar-blade', 3, 9.18, 9.18, NULL, '2026-10-10'),
  (2026, 'longest_stream', 'starcraft-ii-wings-of-liberty', 4, 8.67, 8.67, NULL, '2026-03-12'),
  (2026, 'most_played', 'league-of-legends', 1, 193.97, 193.97, NULL, NULL),
  (2026, 'most_played', 'spelunky-2', 2, 114.6, 114.6, NULL, NULL),
  (2026, 'most_played', '마인크래프트', 3, 61.33, 61.33, NULL, NULL),
  (2026, 'most_played', 'slay-the-spire-2', 4, 19.82, 19.82, NULL, NULL);
