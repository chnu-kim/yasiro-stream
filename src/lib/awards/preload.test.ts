import { describe, expect, it } from "vitest";
import { upcomingIds } from "./preload.ts";
import { pick, startTournament } from "./tournament.ts";

const start = (slots: (string | null)[], third = false) => startTournament("alltime", { size: slots.length, slots }, third);

describe("upcomingIds", () => {
  it("같은 라운드 다음 판: 두 결과 모두 같은 판이라 그 둘", () => {
    expect(upcomingIds(start(["a", "b", "c", "d"]))).toEqual(["c", "d"]);
  });
  it("라운드 끝 판: 다음 라운드 상대 + 지금 판 후보는 뺀다", () => {
    const s = pick(start(["a", "b", "c", "d"]), "a", 0);
    // 지금 판 c·d(라운드 끝). 다음은 결승 a vs (c 또는 d) → 지금 판 후보를 빼면 a만
    expect(upcomingIds(s)).toEqual(["a"]);
    const s8 = pick(pick(pick(start(["a", "b", "c", "d", "e", "f", "g", "h"]), "a", 0), "c", 1), "e", 2);
    // 지금 판 g·h. 다음은 8강→4강 첫 판(a vs c)
    expect(upcomingIds(s8)).toEqual(["a", "c"]);
  });
  it("3·4위전(결승 앞) 다음은 결승: 4강 승자 둘", () => {
    const s = pick(pick(start(["a", "b", "c", "d"], true), "a", 0), "c", 1);
    // 지금 판 3·4위전 b vs d → 다음 결승 a vs c(어느 쪽이 이겨도 같다)
    expect(upcomingIds(s)).toEqual(["a", "c"]);
  });
  it("마지막 판·끝난 상태는 []", () => {
    const two = start(["a", "b"]);
    expect(upcomingIds(two)).toEqual([]);
    expect(upcomingIds(pick(two, "a", 0))).toEqual([]);
  });
});
