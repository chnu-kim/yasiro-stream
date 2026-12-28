// hook 시험: node .claude/hooks/test-hooks.mjs  (run.sh를 bash로 거쳐 실제 등록 경로 그대로 돌린다)
// 막혀야 할 입력이 실제로 막히는지 본다. 예전 hook은 jq가 없어 조용히 통과했는데 아무도 몰랐다.
import { spawnSync } from 'node:child_process';
import { writeFileSync, mkdtempSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..').replace(/\\/g, '/');
const run = (name, input) => {
  const r = spawnSync('bash', [join(here, 'run.sh'), name], { input: JSON.stringify(input), encoding: 'utf8' });
  return { code: r.status, out: r.stdout, err: r.stderr };
};
const tmp = mkdtempSync(join(tmpdir(), 'hooks-'));
const transcript = (rows) => { const p = join(tmp, Math.random().toString(36).slice(2) + '.jsonl'); writeFileSync(p, rows.map((r) => JSON.stringify(r)).join('\n')); return p; };
const user = (t) => ({ type: 'user', message: { content: t } });
const said = (t) => ({ type: 'assistant', message: { content: [{ type: 'text', text: t }] } });
const skill = (s) => ({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'Skill', input: { skill: s } }] } });
const tool = (name, input) => ({ type: 'assistant', message: { content: [{ type: 'tool_use', name, input }] } });
const research = (body) => { const d = join(tmp, 'work', 'x', 'research'); mkdirSync(d, { recursive: true }); const p = join(d, Math.random().toString(36).slice(2) + '.md'); writeFileSync(p, body); return p; };
const TABLE = '| 정할 것 | 본 사례 | 그렇게 한 이유 | 근거 강도 | 출처 | 확인 | 우리 조건에서 | 반대 근거 | 결정 |\n|---|---|---|---|---|---|---|---|---|';
const draft ='설명 한 줄 초안: 「가장 많이 웃은 게임」, 「가장 많이 욕한 게임」';

const cases = [
  ['마이그레이션: 기존 파일 수정은 막힘', run('guard-migrations', { tool_input: { file_path: `${root}/migrations/0015_award_picks.sql` } }), (r) => r.code === 2],
  ['마이그레이션: Windows 경로도 막힘', run('guard-migrations', { tool_input: { file_path: `${root}/migrations/0015_award_picks.sql`.replace(/\//g, '\\') } }), (r) => r.code === 2],
  ['마이그레이션: 새 파일은 통과', run('guard-migrations', { tool_input: { file_path: `${root}/migrations/9999_new.sql` } }), (r) => r.code === 0],
  ['마이그레이션: 다른 파일은 통과', run('guard-migrations', { tool_input: { file_path: `${root}/src/lib/json.ts` } }), (r) => r.code === 0],
  ['route: NextResponse 있는 파일은 막힘', (() => { const f = join(tmp, 'src', 'app', 'api', 'x'); mkdirSync(f, { recursive: true }); writeFileSync(join(f, 'route.ts'), "import { NextResponse } from 'next/server'\n"); return run('check-route-handler', { tool_input: { file_path: join(f, 'route.ts') } }); })(), (r) => r.code === 2],
  ['route: 실제 route 파일은 통과', run('check-route-handler', { tool_input: { file_path: `${root}/src/app/api/awards/draw/route.ts` } }), (r) => r.code === 0],
  ['알림: 문구 요청에 screen-copy', run('prompt-router', { prompt: '설명 한 줄 다시 써 줘' }), (r) => r.code === 0 && r.out.includes('screen-copy')],
  ['알림: 조사 요청에 research-verify', run('prompt-router', { prompt: '유사한 사례를 조사해' }), (r) => r.out.includes('research-verify')],
  ['알림: 관계없는 요청은 조용', run('prompt-router', { prompt: '테스트 돌려' }), (r) => r.code === 0 && r.out === ''],
  ['게이트: 스킬 없이 문구 초안은 막힘', run('reply-gate', { transcript_path: transcript([user('문구 바꿔'), said(draft)]) }), (r) => r.out.includes('"block"') && r.out.includes('screen-copy')],
  ['게이트: 스킬 연 뒤 초안은 통과', run('reply-gate', { transcript_path: transcript([user('문구 바꿔'), skill('screen-copy'), said(draft)]) }), (r) => r.out === ''],
  ['게이트: 에이전트 조사 결과를 대조 없이 전달하면 막힘', run('reply-gate', { transcript_path: transcript([user('조사해'), user('[Subagent hand-back] 결과'), said('결과입니다')]) }), (r) => r.out.includes('research-verify')],
  ['게이트: 대조 스킬 연 뒤에는 통과', run('reply-gate', { transcript_path: transcript([user('조사해'), skill('research-verify'), user('[Subagent hand-back] 결과'), said('결과입니다')]) }), (r) => r.out === ''],
  ['게이트: 두 번째 멈춤(stop_hook_active)은 통과', run('reply-gate', { stop_hook_active: true, transcript_path: transcript([user('문구'), said(draft)]) }), (r) => r.out === ''],
  ['문서: awards 코드를 문서 안 읽고 고치면 막힘', run('doc-guard', { tool_input: { file_path: `${root}/src/lib/awards/result.ts` }, transcript_path: transcript([user('고쳐')]) }), (r) => r.code === 2],
  ['문서: awards 문서를 읽었으면 통과', run('doc-guard', { tool_input: { file_path: `${root}/src/lib/awards/result.ts` }, transcript_path: transcript([user('고쳐'), { type: 'assistant', message: { content: [{ type: 'tool_use', name: 'Read', input: { file_path: `${root}/docs/agent/awards.md`.replace(/\//g, '\\') } }] } }]) }), (r) => r.code === 0],
  ['문서: games 문서만 읽고 awards 고치면 막힘', run('doc-guard', { tool_input: { file_path: `${root}/src/app/awards/page.tsx` }, transcript_path: transcript([user('고쳐'), { type: 'assistant', message: { content: [{ type: 'tool_use', name: 'Read', input: { file_path: `${root}/docs/agent/games.md` } }] } }]) }), (r) => r.code === 2],
  ['문서: 관계없는 파일은 통과', run('doc-guard', { tool_input: { file_path: `${root}/src/lib/json.ts` }, transcript_path: transcript([user('고쳐')]) }), (r) => r.code === 0],
  ['화면: 새 화면 파일을 스킬 없이 만들면 막힘', run('screen-gate', { tool_input: { file_path: `${root}/src/app/awards/zzz/New.tsx` }, transcript_path: transcript([user('진행해')]) }), (r) => r.code === 2],
  ['화면: design-decision 연 뒤에는 통과', run('screen-gate', { tool_input: { file_path: `${root}/src/app/awards/zzz/New.module.css` }, transcript_path: transcript([user('진행해'), skill('design-decision')]) }), (r) => r.code === 0],
  ['화면: 이미 있는 파일 수정은 통과', run('screen-gate', { tool_input: { file_path: `${root}/src/app/awards/page.tsx` }, transcript_path: transcript([user('고쳐')]) }), (r) => r.code === 0],
  ['화면: API·테스트 파일은 통과', run('screen-gate', { tool_input: { file_path: `${root}/src/app/api/zzz/X.tsx` }, transcript_path: transcript([user('고쳐')]) }), (r) => r.code === 0],
  ['게이트: 화면 고치고 다시 안 보면 막힘', run('reply-gate', { transcript_path: transcript([user('고쳐'), tool('Edit', { file_path: `${root}/src/app/awards/picks/picks.module.css` }), said('고쳤습니다')]) }), (r) => r.out.includes('다시 찍어')],
  ['게이트: 고친 뒤 바로 보이는 스크린샷이면 통과', run('reply-gate', { transcript_path: transcript([user('고쳐'), tool('Edit', { file_path: `${root}/src/app/awards/picks/picks.module.css` }), tool('mcp__x__take_screenshot', { pageId: 1 }), said('고쳤습니다')]) }), (r) => r.out === ''],
  ['게이트: 고친 뒤 캡처 파일을 Read하면 통과', run('reply-gate', { transcript_path: transcript([user('고쳐'), tool('Edit', { file_path: `${root}/src/app/a/B.tsx` }), tool('Read', { file_path: 'C:/x/after.png' }), said('고쳤습니다')]) }), (r) => r.out === ''],
  ['게이트: 수정 전에 찍은 캡처만 보면 막힘', run('reply-gate', { transcript_path: transcript([user('고쳐'), tool('Read', { file_path: 'C:/x/before.png' }), tool('Edit', { file_path: `${root}/src/app/a/B.tsx` }), said('고쳤습니다')]) }), (r) => r.out.includes('다시 찍어')],
  ['게이트: 고친 시각보다 오래된 캡처 파일은 막힘', (() => { const png = join(tmp, 'old.png'); writeFileSync(png, ''); const later = new Date(Date.now() + 3600e3).toISOString(); return run('reply-gate', { transcript_path: transcript([user('고쳐'), { ...tool('Edit', { file_path: `${root}/src/app/a/B.tsx` }), timestamp: later }, tool('Read', { file_path: png }), said('고쳤습니다')]) }); })(), (r) => r.out.includes('다시 찍어')],
  ['게이트: "화면 확인 못 함"을 밝히면 통과', run('reply-gate', { transcript_path: transcript([user('고쳐'), tool('Edit', { file_path: `${root}/src/app/a/B.tsx` }), said('고쳤지만 화면 확인 못 함: 서버가 꺼짐')]) }), (r) => r.out === ''],
  ['조사표: 빈칸 있으면 막힘', run('research-table', { tool_input: { file_path: research(`${TABLE}\n| 위계 | 멜론 | | 팀이 직접 | https://a | 직접 봄 | 맞음 | 없음 | 큰 이름 |`) } }), (r) => r.code === 2 && r.err.includes('비었다')],
  ['조사표: 다 차면 통과', run('research-table', { tool_input: { file_path: research(`${TABLE}\n| 위계 | 멜론 \`shots/m.png\` | 이름이 먼저 | 팀이 직접 | https://a | 직접 봄 | 맞음 | 없음 | 큰 이름 |`) } }), (r) => r.code === 0],
  ['조사표: 표 없는 메모는 통과', run('research-table', { tool_input: { file_path: research('# 메모\n그냥 적은 글') } }), (r) => r.code === 0],
];
let fail = 0;
for (const [name, r, ok] of cases) { const pass = ok(r); if (!pass) fail++; console.log(`${pass ? '통과' : '실패'}  ${name}${pass ? '' : `  (exit ${r.code}, out ${JSON.stringify(r.out)}, err ${JSON.stringify(r.err)})`}`); }
console.log(fail ? `\n${fail}건 실패` : `\n${cases.length}건 모두 통과`);
process.exit(fail ? 1 : 0);
