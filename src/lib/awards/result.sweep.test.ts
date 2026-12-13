// 결과 무대: 세로 포스터(3:4)와 가로 사진(wide 칸)이 화면 크기마다 링·트로피·글자와 부딪히지 않는지 훑는다
import { describe, expect, it } from "vitest";
import { PHOTO_ASPECT } from "./orbit.ts";
import { RING_END_DROP, TROPHY_SINK, resultFrame, type ResultFrameInput } from "./result.ts";

// 320×568처럼 아주 작은 화면은 포스터 하한(MIN_POSTER) 때문에 글자가 아래로 넘친다(알려진 한계, 무대가 자른다)
const VIEWPORTS: [number, number][] = [
  [1920, 1080], [1920, 935], [1680, 1050], [1568, 764], [1440, 900], [1366, 768], [1366, 640], [1280, 720], [1024, 768],
  [820, 1180], [768, 1024], [430, 932], [414, 896], [390, 844], [375, 667], [360, 740], [360, 640],
];

function check(input: ResultFrameInput) {
  const f = resultFrame(input);
  const cy = f.posterTop + f.posterH / 2;
  const ringTop = cy - f.ringR;
  return {
    // 링이 그림 위 모서리를 감싸고 띄움이 남는다
    cornerGap: f.ringR - Math.hypot(f.posterW / 2, f.posterH / 2),
    // 링 끝(위 반원 남짓)이 그림 아랫변보다 위에서 끝난다. 끝점 x는 ±ringR 근처라 그림 옆을 지나가지 않는다
    endAboveArtBottom: f.posterTop + f.posterH - (cy + f.ringR * RING_END_DROP),
    sideGap: input.width / 2 - f.ringR,
    trophyTopGap: ringTop - f.trophyH * (1 - TROPHY_SINK) - input.navH,
    bottomGap: input.height - (f.bodyTop + input.bodyH),
  };
}

describe.each(VIEWPORTS)("%ix%i", (width, height) => {
  const compact = width <= 640;
  const base: ResultFrameInput = { width, height, navH: compact ? 56 : 64, bodyH: compact ? 280 : 230, kickerW: compact ? 150 : 190 };
  it.each([
    ["세로 포스터 3:4", {}],
    ["가로 사진 wide", { photo: { aspect: PHOTO_ASPECT, cell: "wide" as const } }],
  ])("%s", (_, extra) => {
    const r = check({ ...base, ...extra });
    expect(r).toEqual({
      cornerGap: expect.toSatisfy((v: number) => v >= 11.5),
      endAboveArtBottom: expect.toSatisfy((v: number) => v > 0),
      sideGap: expect.toSatisfy((v: number) => v >= 5.5),
      trophyTopGap: expect.toSatisfy((v: number) => v >= 3.5),
      bottomGap: expect.toSatisfy((v: number) => v >= 0),
    });
  });
});
