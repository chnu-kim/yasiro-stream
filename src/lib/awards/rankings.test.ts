import { describe, expect, it } from "vitest";
import { boardIds, championBoard, nameLines, namesRing, NAMES_RING_COMPACT, NAMES_RING_WIDE, onceColumns, ONCE_MAX_COLUMNS, onceFold, ONCE_FOLD_COMPACT, ONCE_FOLD_SLACK, ONCE_FOLD_WIDE, textEm, unringedScreens, MIN_DECIDED_MATCHES, RANKING_LIMIT, rankTally, winnerLayout, WINNER_POSTER_MAX, type NamesRingSpec, type TallyRow } from "./rankings.ts";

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
  const rec = (rows: TallyRow[]) => Object.fromEntries(rows.filter((r) => r.championships > 0 && names[r.id]).map((r) => [r.id, { wins: r.wins, losses: r.losses }]));

  it("우승 → 승−패 순, 둘 다 같으면 공동(경기식 순위). 우승 1회도 순위에 든다", () => {
    const rows = [row("d", 1, 2, 0), row("c", 2, 7, 1), row("a", 3, 6, 0), row("b", 2, 6, 0), row("f", 1, 4, 0), row("e", 1, 3, 1), row("z", 0, 0, 1)];
    expect(championBoard(rows, nameOf)).toEqual({
      groups: [
        { rank: 1, championships: 3, diff: 6, ids: ["a"] },
        // 7승 1패와 6승 0패는 둘 다 +6이라 공동
        { rank: 2, championships: 2, diff: 6, ids: ["b", "c"] },
        { rank: 4, championships: 1, diff: 4, ids: ["f"] },
        // 3승 1패와 2승 0패는 둘 다 +2
        { rank: 5, championships: 1, diff: 2, ids: ["d", "e"] },
      ],
      once: [],
      records: rec(rows),
    });
  });

  it("운영 5판 모양: 4승 0패 둘이 공동 1위, 2승 0패 셋이 공동 3위", () => {
    const rows = [row("a", 1, 4, 0), row("b", 1, 4, 0), row("c", 1, 2, 0), row("d", 1, 2, 0), row("e", 1, 2, 0)];
    expect(championBoard(rows, nameOf).groups).toEqual([
      { rank: 1, championships: 1, diff: 4, ids: ["b", "a"] },
      { rank: 3, championships: 1, diff: 2, ids: ["d", "c", "e"] },
    ]);
  });

  it("목록에 없는 게임(이름 없음)과 우승 0회는 뺀다. 이름이 같으면 id 순", () => {
    const same = (id: string) => (id === "x" ? undefined : "같은 이름");
    const rows = [row("q", 2, 0, 0), row("x", 5, 0, 0), row("p", 2, 0, 0), row("r", 2, 0, 0), row("o", 0, 3, 0)];
    const board = championBoard(rows, same);
    expect(board.groups).toEqual([{ rank: 1, championships: 2, diff: 0, ids: ["p", "q", "r"] }]);
    expect(Object.keys(board.records).sort()).toEqual(["p", "q", "r"]);
  });

  it("라틴·한글이 섞여도 localeCompare('ko') 하나로 정한다(id 순이 아님)", () => {
    const mixed: Record<string, string> = { a1: "가나", z9: "Apple", m5: "나비" };
    const rows = [row("z9", 1, 0, 0), row("m5", 1, 0, 0), row("a1", 1, 0, 0)];
    const expected = ["a1", "m5", "z9"].sort((x, y) => mixed[x].localeCompare(mixed[y], "ko"));
    expect(championBoard(rows, (id) => mixed[id]).groups[0].ids).toEqual(expected);
  });

  it("상위 자르기는 묶음 단위. 표에 못 든 우승 1회는 once(가나다), 못 든 2회 이상은 뺀다", () => {
    const rows = [row("a", 5, 0, 0), row("b", 4, 1, 0), row("c", 4, 1, 0), row("d", 3, 0, 0), row("f", 1, 3, 0), row("e", 1, 1, 0)];
    // limit 2: a(1개) → b·c 묶음은 통째로(합 3개) → d는 빠지고, 우승 1회 e·f는 once로
    const cut = championBoard(rows, nameOf, 2);
    expect(cut.groups.map((g) => g.ids)).toEqual([["a"], ["b", "c"]]);
    expect(cut.once).toEqual(["e", "f"]);
    expect(Object.keys(cut.records).sort()).toEqual(["a", "b", "c", "e", "f"]);
    const all = championBoard(rows, nameOf);
    expect(all.groups).toHaveLength(5);
    expect(all.once).toEqual([]);
  });

  it("빈 입력", () => {
    expect(championBoard([], nameOf)).toEqual({ groups: [], once: [], records: {} });
  });
});

describe("boardIds", () => {
  it("묶음 순서대로, 그다음 우승 1회", () => {
    expect(boardIds({ groups: [{ rank: 1, championships: 3, diff: 3, ids: ["a"] }, { rank: 2, championships: 2, diff: 1, ids: ["c", "b"] }], once: ["d"], records: {} })).toEqual(["a", "c", "b", "d"]);
    expect(boardIds({ groups: [], once: [], records: {} })).toEqual([]);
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

describe("onceFold", () => {
  it("넓은 화면 12, 모바일 8, 여유 2", () => {
    expect(ONCE_FOLD_WIDE).toBe(12);
    expect(ONCE_FOLD_COMPACT).toBe(8);
    expect(ONCE_FOLD_SLACK).toBe(2);
  });

  it("limit + slack 이하이면 다 보이고 숨는 것이 없다", () => {
    expect(onceFold(0, 12)).toEqual({ shown: 0, hidden: 0 });
    expect(onceFold(5, 12)).toEqual({ shown: 5, hidden: 0 });
    expect(onceFold(14, 12)).toEqual({ shown: 14, hidden: 0 });
    expect(onceFold(10, 8)).toEqual({ shown: 10, hidden: 0 });
  });

  it("넘으면 앞에서 limit개, 나머지는 숨는다", () => {
    expect(onceFold(15, 12)).toEqual({ shown: 12, hidden: 3 });
    expect(onceFold(33, 12)).toEqual({ shown: 12, hidden: 21 });
    expect(onceFold(33, 8)).toEqual({ shown: 8, hidden: 25 });
  });

  it("여유를 바꿀 수 있고, 음수는 0으로 본다", () => {
    expect(onceFold(9, 8, 0)).toEqual({ shown: 8, hidden: 1 });
    expect(onceFold(-3, 8)).toEqual({ shown: 0, hidden: 0 });
  });
});

describe("textEm", () => {
  it("한글은 전각, 영문 대·소문자·숫자·공백·문장부호는 좁게", () => {
    expect(textEm("광화")).toBe(2);
    expect(textEm("Ab1")).toBeCloseTo(0.66 + 0.54 + 0.66);
    expect(textEm("a b")).toBeCloseTo(0.54 + 0.3 + 0.54);
    expect(textEm(":'")).toBeCloseTo(0.8);
    expect(textEm("")).toBe(0);
  });
});

describe("nameLines", () => {
  it("한 줄에 들면 어림 폭 하나", () => {
    expect(nameLines("  소파 탐정 ", 20, 240)).toEqual([20 * (4 + 0.3)]);
  });

  it("넘치면 단어 경계에서 줄을 바꾸고, 줄 폭은 최대 폭", () => {
    // 한 단어 4글자 = 80px, 최대 170: "가나다라 마바사아"(80 + 6 + 80 = 166)까지 한 줄, 다음 단어는 둘째 줄
    expect(nameLines("가나다라 마바사아 자차카타", 20, 170)).toEqual([170, 170]);
  });

  it("한 줄보다 긴 단어는 글자 단위로 자른다(앞 줄이 차 있으면 새 줄에서)", () => {
    // 10글자 = 200px, 최대 100 → 5글자씩 두 줄
    expect(nameLines("가나다라마바사아자차", 20, 100)).toEqual([100, 100]);
    // 짧은 단어 뒤 긴 단어: 1 + 2줄
    expect(nameLines("가 나다라마바사아자차카", 20, 100)).toEqual([100, 100, 100]);
  });
});

describe("namesRing", () => {
  const short = ["광화", "돈 드랍 더 케이크", "로스트 위키: 코즐로프카", "피스 바이 피스", "너의 가짜를 사랑한다"];

  it("짧은 이름 다섯은 하한(데스크톱 380, 모바일 300)", () => {
    expect(namesRing(short, NAMES_RING_WIDE)).toEqual({ diameter: 380, fontSize: 24, fits: true });
    expect(namesRing(short, NAMES_RING_COMPACT)).toEqual({ diameter: 300, fontSize: 20, fits: true });
  });

  it("이름이 많을수록 지름이 커진다", () => {
    const eight = [...short, "헬테이커", "허 트리즈 : 퍼즐 드림", "소파 탐정"];
    const ring = namesRing(eight, NAMES_RING_WIDE);
    expect(ring.diameter).toBeGreaterThan(380);
    expect(ring.fontSize).toBe(24);
  });

  it("모든 글자 상자 모서리가 링 안쪽 여유(pad) 안에 든다", () => {
    const spec: NamesRingSpec = { fontSize: 20, minFontSize: 20, lineHeight: 1.5, gap: 10, maxLineWidth: 200, pad: 10, min: 0, max: 1000 };
    // 한 줄 이름 둘: 폭 120(6글자), 높이 30 + 10 + 30 = 70 → 가장 먼 모서리 hypot(60, 35)
    const { diameter } = namesRing(["가나다라마바", "가나다라마바"], spec);
    expect(diameter).toBe(Math.ceil(2 * (Math.hypot(60, 35) + 10)));
  });

  it("상한을 넘으면 글자를 줄이고, 가장 작은 글자에서도 넘으면 그 지름 그대로", () => {
    const long = Array.from({ length: 9 }, () => "어디서 많이 본 그 게임을 막대 인간으로 진짜 만들어 봤는데");
    const compact = namesRing(long, NAMES_RING_COMPACT);
    expect(compact.fontSize).toBe(NAMES_RING_COMPACT.minFontSize);
    expect(compact.diameter).toBeGreaterThan(NAMES_RING_COMPACT.max);
    expect(compact.fits).toBe(false);

    const six = [...short, "헬테이커"];
    const shrunk = namesRing(six, { ...NAMES_RING_COMPACT, min: 0, max: 260 });
    expect(shrunk.fontSize).toBeLessThan(NAMES_RING_COMPACT.fontSize);
    expect(shrunk.diameter).toBeLessThanOrEqual(260);
    expect(shrunk.fits).toBe(true);
  });
});

describe("unringedScreens", () => {
  const ok = { diameter: 300, fontSize: 20, fits: true };
  const over = { diameter: 900, fontSize: 15, fits: false };
  it("링에 들지 않는 화면", () => {
    expect(unringedScreens(ok, ok)).toBeNull();
    expect(unringedScreens(ok, over)).toBe("compact");
    expect(unringedScreens(over, ok)).toBe("wide");
    expect(unringedScreens(over, over)).toBe("both");
  });
});
