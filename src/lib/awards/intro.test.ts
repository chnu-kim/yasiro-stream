import { describe, expect, it } from "vitest";
import { INTRO_SEEN_KEY, INTRO_SEEN_TAB_KEY, pickEntranceIntro } from "./intro.ts";

describe("pickEntranceIntro", () => {
  it("처음이면 전체, 예전에 봤으면 짧게", () => {
    expect(pickEntranceIntro({ reduced: false, seenInTab: false, seenBefore: false })).toBe("full");
    expect(pickEntranceIntro({ reduced: false, seenInTab: false, seenBefore: true })).toBe("short");
  });

  it("같은 탭에서 이미 봤으면 완성 장면(돌아가기 링크로 돌아와도 다시 돌지 않는다)", () => {
    expect(pickEntranceIntro({ reduced: false, seenInTab: true, seenBefore: true })).toBe("none");
  });

  it("동작 줄이기는 언제나 완성 장면", () => {
    expect(pickEntranceIntro({ reduced: true, seenInTab: false, seenBefore: false })).toBe("none");
  });

  it("저장 키는 예전 값을 그대로 쓴다(바꾸면 모두 첫 방문이 된다)", () => {
    expect(INTRO_SEEN_KEY).toBe("yasiro-awards-intro-seen");
    expect(INTRO_SEEN_TAB_KEY).not.toBe(INTRO_SEEN_KEY);
  });
});
