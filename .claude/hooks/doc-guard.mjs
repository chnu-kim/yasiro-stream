// PreToolUse(Edit|Write|MultiEdit): 어워즈·게임 코드를 고치기 전에 그 영역 문서(docs/agent/*.md)를 이 대화에서 읽었는지 본다.
// 2026-12-28 CLAUDE.md에서 큰 절을 docs/agent/로 옮겼다. 자동으로 읽히지 않게 됐으니 고치는 순간에 걸어 둔다.
import { readFileSync, existsSync } from 'node:fs';
import { readInput, norm } from './lib.mjs';

const input = readInput();
const file = norm(input.tool_input?.file_path);
const areas = [
  [/\/src\/(app|lib)\/(api\/)?awards\/|\/src\/app\/awards\//, 'docs/agent/awards.md'],
  [/\/src\/(app|lib)\/(api\/)?games\/|\/src\/app\/games\/|\/scripts\/games-/, 'docs/agent/games.md'],
];
const need = areas.find(([re]) => re.test(file))?.[1];
if (!need) process.exit(0);
const path = input.transcript_path;
if (!path || !existsSync(path)) process.exit(0);
const read = readFileSync(path, 'utf8').split(/\r?\n/).some((l) => {
  if (!l.includes('"Read"') && !l.includes('"Bash"')) return false;
  try {
    const r = JSON.parse(l);
    return (r.message?.content || []).some?.((c) => c.type === 'tool_use'
      && ((c.name === 'Read' && norm(c.input?.file_path).endsWith(need))
        || (c.name === 'Bash' && /(cat|sed|head|less)\b/.test(c.input?.command || '') && norm(c.input?.command).includes(need))));
  } catch { return false; }
});
if (!read) {
  process.stderr.write(`${need}를 이 대화에서 아직 읽지 않았습니다. 이 영역의 규칙·배포 순서가 거기 있습니다. 먼저 읽고 다시 고치세요.\n`);
  process.exit(2);
}
