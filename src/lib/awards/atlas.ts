/** 오프닝 포스터 아틀라스 배치: 칸을 그림 비율(aspect = 가로/세로)로 지키며 size² 안에 n칸이 들어가는 가장 큰 칸.
 *  예전 배치(12열 고정, 줄이 넘치면 칸 높이를 줄임)는 133편에서 칸이 정사각형이 되어, 판이 포스터 가운데만 1.33배로 보이다가
 *  대결 카드로 바뀌며 그림이 줄어들고 또렷해졌다(2026-12-15 운영 녹화) */
export function atlasGrid(n: number, size: number, aspect: number): { cols: number; rows: number; cw: number; ch: number } {
  const count = Math.max(1, n);
  for (let cols = 1; ; cols++) {
    const cw = Math.floor(size / cols);
    const ch = Math.floor(cw / aspect);
    const rows = Math.ceil(count / cols);
    if (rows * ch <= size) return { cols, rows, cw, ch };
  }
}
