-- 어워즈 선정 부문 숫자 줄 「평균의 N배」의 평균(0015 award_picks와 짝). 부문마다 한 값.
-- scream·laugh·swear: 2026년에 1시간 이상 한 게임 134편의 게임별 시간당 횟수 평균(work/selection award_*.json ranked).
-- longest_stream: 2026년 방송·게임 조합 268개(같은 날 나뉜 다시보기는 합침)의 그 게임 시간 평균.
-- most_played는 평균 비교를 쓰지 않아 행이 없다(2026-12-28 사용자 결정 「45번 방송 (총 194시간)」).
-- 배수는 코드가 score / mean으로 계산한다. 고칠 때는 새 마이그레이션으로 덮어쓴다.
CREATE TABLE IF NOT EXISTS award_pick_means (
  year     INTEGER NOT NULL CHECK (year BETWEEN 2026 AND 2100),
  category TEXT    NOT NULL CHECK (category IN ('scream', 'laugh', 'swear', 'longest_stream')),
  mean     REAL    NOT NULL CHECK (mean > 0),
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  PRIMARY KEY (year, category)
);

INSERT OR REPLACE INTO award_pick_means (year, category, mean) VALUES
  (2026, 'scream', 5.1259),
  (2026, 'laugh', 11.4599),
  (2026, 'swear', 10.3231),
  (2026, 'longest_stream', 3.5542);
