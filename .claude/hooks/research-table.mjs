// PostToolUse(Edit|Write|MultiEdit): work/**/research/*.md에 조사표(research-verify 스킬의 칸)가 있으면 모양을 검사한다.
// 통과 판정을 내 보고가 아니라 스크립트로 한다(2026-12-28 다른 세션 조언). 모자라면 exit 2로 Claude에게 되돌린다.
// 조사표가 없는 메모 파일은 건드리지 않는다.
import { readFileSync, existsSync } from 'node:fs';
import { readInput, norm } from './lib.mjs';
import { checkTable } from '../skills/research-verify/scripts/table.mjs';

const input = readInput();
const raw = input.tool_input?.file_path;
if (!/\/work\/.+\/research\/[^/]+\.md$/.test(norm(raw)) || !existsSync(raw)) process.exit(0);
const bad = checkTable(readFileSync(raw, 'utf8'));
if (bad && bad.length) {
  process.stderr.write(`조사표가 아직 모자랍니다(시안으로 넘어가지 않는다):\n- ${bad.slice(0, 12).join('\n- ')}${bad.length > 12 ? `\n- …외 ${bad.length - 12}건` : ''}\n`);
  process.exit(2);
}
