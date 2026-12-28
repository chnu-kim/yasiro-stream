// PostToolUse(Edit|Write|MultiEdit): Route Handler에서 opennextjs/cloudflare 번들링을 깨뜨리는 패턴을 잡는다.
import { existsSync, readFileSync } from 'node:fs';
import { readInput, norm } from './lib.mjs';

const file = norm(readInput().tool_input?.file_path);
if (/\/src\/app\/.*route\.tsx?$/.test(file) && existsSync(file)) {
  const hits = readFileSync(file, 'utf8').split(/\r?\n/)
    .map((l, i) => [i + 1, l]).filter(([, l]) => /NextResponse|export const runtime/.test(l));
  if (hits.length) {
    process.stderr.write(`${file}: NextResponse와 runtime 선언은 opennextjs/cloudflare 번들링을 깨뜨립니다. 네이티브 Response를 쓰고 runtime 선언을 지우세요.\n`
      + hits.map(([n, l]) => `${n}: ${l}`).join('\n') + '\n');
    process.exit(2);
  }
}
