// PreToolUse(Edit|Write|MultiEdit): 이미 있는 D1 마이그레이션 파일의 수정·덮어쓰기를 막는다.
// wrangler는 파일명으로 적용 여부를 추적하므로, 적용된 파일을 고쳐도 원격 DB에는 반영되지 않는다.
import { existsSync } from 'node:fs';
import { readInput, norm } from './lib.mjs';

const file = norm(readInput().tool_input?.file_path);
if (/\/migrations\/[^/]+\.sql$/.test(file) && existsSync(file)) {
  process.stderr.write(`기존 마이그레이션(${file})은 수정할 수 없습니다. 다음 번호의 새 파일로 변경을 추가하세요 (d1-migration 스킬 참고).\n`);
  process.exit(2);
}
