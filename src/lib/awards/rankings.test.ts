import { describe, expect, it } from "vitest";
import { boardIds, championBoard, onceColumns, ONCE_MAX_COLUMNS, MIN_DECIDED_MATCHES, RANKING_LIMIT, rankTally, winnerLayout, WINNER_POSTER_MAX, type TallyRow } from "./rankings.ts";

const row = (id: string, championships: number, wins: number, losses: number, appearances = 1): TallyRow => ({ id, appearances, championships, wins, losses });
const ids = (rows: TallyRow[]) => rows.map((r) => r.id);

describe("rankTally", () => {
  it("상수와 그대로 전달하는 값", () => {
    expect(RANKING_LIMIT).toBe(10);
    expect(MIN_DECIDED_MATCHES).toBe(10);
    expect(rankTally(7, [])).toEqual({ runs: 7, minMatches: 10, byChampionships: [], byWinRate: [] });
  });

  it("우승 횟수: 0회 제외, 우승 → 승률 → 대결 수 → id", () => {
    const rows = [
      row("zero", 0, 50, 0),
      row("b", 2, 4, 1),
      row("a", 3, 1, 9),
      // 우승 2, 승률 4/5와 같음(8/10), 대결 수 더 많음
      row("c", 2, 8, 2),
      // 우승 2, 승률 더 높음
      row("d", 2, 9, 1),
      // id 동률 단계: e·f는 모두 같고 id 순
      row("f", 1, 1, 1),
      row("e", 1, 1, 1),
    ];
    expect(ids(rankTally(1, rows).byChampionships)).toEqual(["a", "d", "c", "b", "e", "f"]);
  });

  it("승률: 대결 9판은 제외, 10판부터. 승률 → 대결 수 → 우승 → id", () => {
    const rows = [
      row("nine", 5, 9, 0),
      row("ten", 0, 5, 5),
      // 1/2 vs 2/4 교차곱 동률 → 대결 수
      row("half20", 0, 10, 10),
      row("full", 0, 10, 0),
      row("p70", 0, 7, 3),
      // 대결 수·승률 같으면 우승 많은 쪽
      row("p70c", 2, 7, 3),
      // 모두 같으면 id
      row("p70b", 0, 7, 3),
    ];
    expect(ids(rankTally(1, rows).byWinRate)).toEqual(["full", "p70c", "p70", "p70b", "half20", "ten"]);
  });

  it("0판(0/0)끼리도 비교가 깨지지 않는다(우승 목록)", () => {
    expect(ids(rankTally(1, [row("y", 1, 0, 0), row("x", 1, 0, 0), row("w", 1, 1, 0)]).byChampionships)).toEqual(["w", "x", "y"]);
  });

  it("RANKING_LIMIT개로 자르고 입력을 바꾸지 않는다", () => {
    const rows = Array.from({ length: 15 }, (_, i) => row(`g${String(i).padStart(2, "0")}`, 15 - i, 10 + i, 0));
    const copy = structuredClone(rows);
    const r = rankTally(3, rows);
    expect(r.byChampionships).toHaveLength(10);
    expect(r.byChampionships[0].id).toBe("g00");
    expect(r.byWinRate).toHaveLength(10);
    expect(r.byWinRate[0].id).toBe("g14");
    expect(rows).toEqual(copy);
  });
});

describe("championBoard", () => {
  const names: Record<string, string> = { a: "사이하테역", b: "데스게임 보고서", c: "서브노티카 2", d: "브레드와 프레드", e: "아오오니2", f: "프랫폴" };
  const nameOf = (id: string) => names[id];

  it("같은 우승 수는 같은 번호(경기식 순위), 묶음 안은 가나다, 우승 1회는 이름만 가나다", () => {
    const rows = [row("d", 1, 1, 0), row("c", 2, 4, 0), row("a", 3, 6, 0), row("b", 2, 4, 1), row("f", 1, 1, 0), row("e", 1, 1, 0), row("z", 0, 0, 1)];
    expect(championBoard(rows, nameOf)).toEqual({
      groups: [
        { rank: 1, championships: 3, ids: ["a"] },
        { rank: 2, championships: 2, ids: ["b", "c"] },
      ],
      once: ["d", "e", "f"],
    });
  });

  it("공동 1위, 그다음 순위는 묶음 크기만큼 건너뛴다", () => {
    const rows = [row("c", 4, 0, 0), row("a", 4, 0, 0), row("b", 2, 0, 0)];
    expect(championBoard(rows, nameOf).groups).toEqual([
      { rank: 1, championships: 4, ids: ["a", "c"] },
      { rank: 3, championships: 2, ids: ["b"] },
    ]);
  });

  it("목록에 없는 게임(이름 없음)과 우승 0회는 뺀다. 이름이 같으면 id 순", () => {
    const same = (id: string) => (id === "x" ? undefined : "같은 이름");
    const rows = [row("q", 2, 0, 0), row("x", 5, 0, 0), row("p", 2, 0, 0), row("r", 2, 0, 0), row("o", 0, 3, 0), row("s", 1, 0, 0), row("n", 1, 0, 0), row("m", 1, 0, 0)];
    expect(championBoard(rows, same)).toEqual({ groups: [{ rank: 1, championships: 2, ids: ["p", "q", "r"] }], once: ["m", "n", "s"] });
  });

  it("라틴·한글이 섞여도 localeCompare('ko') 하나로 정한다(id 순이 아님)", () => {
    const mixed: Record<string, string> = { a1: "가나", z9: "Apple", m5: "나비" };
    const rows = [row("z9", 1, 0, 0), row("m5", 1, 0, 0), row("a1", 1, 0, 0)];
    const expected = ["a1", "m5", "z9"].sort((x, y) => mixed[x].localeCompare(mixed[y], "ko"));
    expect(championBoard(rows, (id) => mixed[id]).once).toEqual(expected);
  });

  it("상위 자르기는 묶음 단위: limit에 닿은 뒤의 묶음만 뺀다", () => {
    const rows = [row("a", 5, 0, 0), row("b", 4, 0, 0), row("c", 4, 0, 0), row("d", 3, 0, 0), row("e", 2, 0, 0)];
    // limit 2: a(1개) → b·c 묶음은 통째로(합 3개) → d부터 뺀다
    expect(championBoard(rows, nameOf, 2).groups.map((g) => g.ids)).toEqual([["a"], ["b", "c"]]);
    expect(championBoard(rows, nameOf).groups).toHaveLength(4);
  });

  it("빈 입력, 우승 2회 이상이 없으면 묶음 없음", () => {
    expect(championBoard([], nameOf)).toEqual({ groups: [], once: [] });
    expect(championBoard([row("a", 1, 1, 0)], nameOf)).toEqual({ groups: [], once: ["a"] });
  });
});

describe("boardIds", () => {
  it("묶음 순서대로, 그다음 우승 1회", () => {
    expect(boardIds({ groups: [{ rank: 1, championships: 3, ids: ["a"] }, { rank: 2, championships: 2, ids: ["c", "b"] }], once: ["d"] })).toEqual(["a", "c", "b", "d"]);
    expect(boardIds({ groups: [], once: [] })).toEqual([]);
  });
});

describe("winnerLayout", () => {
  it("한 게임은 단독, 둘·셋은 포스터, 넷 이상은 이름 목록", () => {
    expect(WINNER_POSTER_MAX).toBe(3);
    expect(winnerLayout(1)).toBe("solo");
    expect(winnerLayout(2)).toBe("posters");
    expect(winnerLayout(3)).toBe("posters");
    expect(winnerLayout(4)).toBe("names");
    expect(winnerLayout(5)).toBe("names");
  });
});

describe("onceColumns", () => {
  it("항목이 열 수보다 적으면 1열, 아니면 최대 열 수", () => {
    expect(ONCE_MAX_COLUMNS).toBe(2);
    expect(onceColumns(0)).toBe(1);
    expect(onceColumns(1)).toBe(1);
    expect(onceColumns(2)).toBe(2);
    expect(onceColumns(7)).toBe(2);
  });

  it("최대 열 수를 바꿀 수 있다", () => {
    expect(onceColumns(2, 3)).toBe(1);
    expect(onceColumns(3, 3)).toBe(3);
  });
});
