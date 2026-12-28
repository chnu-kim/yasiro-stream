// UserPromptSubmit: 사용자 메시지에 문구·디자인·조사 관련 말이 있으면 먼저 거칠 스킬을 알린다.
// 규칙이 메모리 글로만 있으면 일하는 순간에 안 걸려서 되풀이됐다(2026-12-28). stdout은 Claude의 맥락에 붙는다.
import { readInput } from './lib.mjs';

const p = String(readInput().prompt || '');
const notes = [];
if (/문구|카피|멘트|설명\s*한\s*줄|숫자\s*한\s*줄|라벨|자막|제목|이름\s*짓|네이밍|말투|한국어/.test(p))
  notes.push('화면 문구가 걸린 요청이다. 문장을 쓰기 전에 screen-copy 스킬을 연다. 내 문장 초안을 먼저 내지 않는다.');
if (/디자인|시안|연출|화면|다듬|레이아웃|애니메이션|모션|레퍼런스|룩|느낌|별로|구려|좆같/.test(p))
  notes.push('디자인·연출이 걸린 요청이다. design-decision 스킬의 단계와 확인 목록을 따른다.');
if (/조사|리서치|사례|레퍼런스|근거|찾아/.test(p))
  notes.push('조사가 걸린 요청이다. research-verify 스킬을 따른다: 사례마다 "무엇"과 "그 서비스가 왜 그렇게 했는지 밝힌 근거"를 찾고, 부족하면 추가 조사, 추론으로 채우지 않는다. 결과는 직접 대조한 뒤에만 보인다.');
if (notes.length) process.stdout.write('[하네스 알림]\n- ' + notes.join('\n- ') + '\n');
