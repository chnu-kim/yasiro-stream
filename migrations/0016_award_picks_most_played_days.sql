-- 어워즈 선정 부문 '가장 많이 한 게임'(most_played)의 score를 그해 게임 시간 합에서 그 게임을 한 방송 날 수로 바꾼다
-- (2026-12-28 사용자 결정: 화면 숫자 「45번 방송 (총 194시간)」, 설명 「2026년 방송에서 가장 자주 한 게임」).
-- 같은 날 (1)·(2)로 나뉜 다시보기는 하루로 센다. hours(그해 게임 시간 합)는 그대로 남긴다(사용자 요청: 기록해 둔 시간은 둔다).
-- 후보 넷과 순서는 날 수로 세어도 같다(LoL 45 · 스펠렁키 2 34 · 마인크래프트 14 · 슬레이 더 스파이어 2 5). 다른 부문은 그대로.
-- 숫자는 git 밖 work/selection(segments.json · vods-2026.json)에서 gen_award_picks.js와 같은 구간으로 셌다.
UPDATE award_picks SET score = 45 WHERE year = 2026 AND category = 'most_played' AND game_id = 'league-of-legends';
UPDATE award_picks SET score = 34 WHERE year = 2026 AND category = 'most_played' AND game_id = 'spelunky-2';
UPDATE award_picks SET score = 14 WHERE year = 2026 AND category = 'most_played' AND game_id = '마인크래프트';
UPDATE award_picks SET score = 5  WHERE year = 2026 AND category = 'most_played' AND game_id = 'slay-the-spire-2';
