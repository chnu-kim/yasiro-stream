// 석상 생성 작업자: SDF 메시화가 메인 스레드를 수 초 붙잡지 않게(입장 연출 중에 뒤에서 만든다). 결과는 배열을 옮겨(transfer) 보낸다.
import { buildStatue } from './builders';
import type { StatueId } from './index';

type Req = { req: number; id: StatueId; compact: boolean };

self.onmessage = (e: MessageEvent<Req>) => {
  const { req, id, compact } = e.data;
  try {
    const geo = buildStatue(id, compact);
    const attrs: Record<string, { array: ArrayBufferView; itemSize: number }> = {};
    const transfer: ArrayBuffer[] = [];
    for (const [name, a] of Object.entries(geo.attributes)) {
      const arr = (a as { array: Float32Array }).array;
      attrs[name] = { array: arr, itemSize: (a as { itemSize: number }).itemSize };
      transfer.push(arr.buffer as ArrayBuffer);
    }
    const index = geo.index ? geo.index.array : null;
    if (index) transfer.push(index.buffer as ArrayBuffer);
    (self as unknown as Worker).postMessage({ req, ok: true, attrs, index }, transfer);
  } catch (err) {
    (self as unknown as Worker).postMessage({ req, ok: false, error: String(err) });
  }
};
