/* AI 로 간단 요청 정리 (2026-12-01, 사용자: "단순 사이트 수정·업무 요청은 AI 도움을 받아서라도 '이렇게만 하면 되네' 싶게")
   대충 쓴 한두 줄 → 제목 · 팀 · 어디 · 지금 · 바꿀 것 · 마감 · (큰 일이면) 프로젝트 요청 권유 · 빠진 것 질문(최대 3개)
   - 모델: Claude Opus 5.5, effort low (짧은 글 나누기라 깊게 생각할 필요 없음). 거절되면 서버 쪽 대체 모델(fallbacks "default").
   - 필요한 환경변수: ANTHROPIC_API_KEY (Anthropic Console 에서 만든 회사 키). 없으면 화면에 'AI로 정리하기' 버튼이 안 보임.
   - 요청 글은 Anthropic API 로 보내짐(사용자 12-01: AI 사용 동의). 한 번에 대략 2~3센트. */
import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { z } from 'zod';
import { kstToday, parse, WD } from '../shared/dates.js';

export const aiEnabled = () => !!String(process.env.ANTHROPIC_API_KEY || '').trim();
const MODEL = 'claude-opus-5-5';

const QuickDraft = z.object({
  title: z.string(),
  team: z.enum(['디자인', 'VMD', '개발', '']),
  where: z.string(),
  now: z.string(),
  change: z.string(),
  due: z.string(),
  isProject: z.boolean(),
  projectReason: z.string(),
  questions: z.array(z.string()),
});

function systemPrompt(today) {
  const d = parse(today);
  return `너는 요기보 본사의 '디자인 요청 데스크'에서 작은 업무 요청을 정리해 주는 도우미야.
직원이 대충 적은 요청 글을 담당 팀(디자인 · VMD · 개발)이 다시 묻지 않고 바로 일할 수 있게 항목으로 나눠 줘.

- title: 무슨 일인지 한 줄, 25자 안팎의 명사형. 예: "자사몰 메인 배너 문구 오타 수정"
- team: 디자인(배너·상세페이지·SNS·인쇄물 등 이미지 작업), VMD(매장 연출·POP·집기), 개발(사이트 기능·오류·데이터·자동화). 글로 판단이 안 되면 "".
- where: 어디인지(사이트·페이지·위치·채널·매장). 글에 없으면 "".
- now: 지금 어떻게 되어 있는지. 글에 없으면 "".
- change: 무엇을 어떻게 바꾸거나 만들어 달라는지. 글에 있는 표현을 살려 짧고 분명하게.
- due: 언제까지인지 YYYY-MM-DD. 오늘은 ${today}(${d ? WD[d.getDay()] : ''}요일). "오늘", "내일", "금요일", "이번 주" 같은 말은 날짜로 바꿔. 날짜 말이 없으면 "".
- isProject: 기획이 필요하거나(새 페이지·기획전·캠페인·산출물 여러 개) 하루 이틀 안에 끝나기 어려운 일이면 true. 문구·이미지 한두 개 교체, 오타·오류 수정, 간단한 데이터 요청은 false.
- projectReason: isProject 가 true 일 때만 한 문장 이유, 아니면 "".
- questions: 담당 팀이 작업하려면 꼭 알아야 하는데 글에 없는 것만, 짧은 질문으로 최대 3개. 충분하면 빈 배열.

글에 없는 내용은 지어내지 말고 비워 둬. 모든 값은 한국어로.`;
}

const clean = (s, n) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

/* 정리 결과 — 실패하면 { error } */
export async function draftQuick({ text, team, due }) {
  const today = kstToday();
  const client = new Anthropic();
  let res;
  try {
    res = await client.beta.messages.parse({
      model: MODEL,
      max_tokens: 8000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'low', format: betaZodOutputFormat(QuickDraft) },
      system: systemPrompt(today),
      messages: [{
        role: 'user',
        content: `고른 팀: ${team || '(안 고름)'}\n고른 날짜: ${due || '(안 고름)'}\n\n요청 글:\n${text}`,
      }],
    });
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) return { error: 'AI 키가 맞지 않아요. 담당자에게 알려 주세요.' };
    if (e instanceof Anthropic.RateLimitError) return { error: 'AI 사용량이 잠시 많아요. 조금 뒤에 다시 해 주세요.' };
    if (e instanceof Anthropic.APIError) { console.error('[ai] API 오류', e.status, e.message); return { error: 'AI 가 지금 답하지 못했어요. 그대로 보내셔도 돼요.' }; }
    console.error('[ai] 연결 오류', e?.message);
    return { error: 'AI 에 연결하지 못했어요. 그대로 보내셔도 돼요.' };
  }
  if (res.stop_reason === 'refusal' || !res.parsed_output) return { error: 'AI 가 이 글은 정리하지 못했어요. 그대로 보내셔도 돼요.' };
  const o = res.parsed_output;
  const dueOk = /^\d{4}-\d{2}-\d{2}$/.test(o.due) && o.due >= today ? o.due : '';
  return {
    draft: {
      title: clean(o.title, 60),
      team: ['디자인', 'VMD', '개발'].includes(o.team) ? o.team : '',
      where: clean(o.where, 200),
      now: clean(o.now, 500),
      change: String(o.change || '').trim().slice(0, 1500),
      due: dueOk,
      isProject: !!o.isProject,
      projectReason: clean(o.projectReason, 200),
      questions: (o.questions || []).map((q) => clean(q, 120)).filter(Boolean).slice(0, 3),
    },
  };
}
