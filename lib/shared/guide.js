/* '지금 할 일' — 보는 사람(담당 팀 · 요청자 · 그 밖의 직원)과 요청의 단계에 따라 한 줄 + 버튼 (2026-12-02, 12-04 상태 6개에 맞춰 다시 씀)
   12-09 사용자: "1차 완성 → 확인이면 완료 / 1차 완성 → 수정 요청 → 수정본 → 완료" · 진행률 · 상세 댓글 없앰
     → 담당 팀은 '시안' 탭에 파일을 올리고 [N차 시안 보내기]를 눌러야 요청자에게 보이고 알림이 감 (12-10 이름 정리 — 예전 [보내기] · [수정 완료])
     → 요청자는 [이대로 확정](예전 [확인 완료]) · [수정 요청하기]. 개발팀이 주 담당이면 '시안' 대신 '결과'(model.js roundWord)
   돌려주는 값: { tone, title, text?, hint?, acts: [{ do, label, primary? }] }
     text — 사실(까닭 · 날짜 · 메모), 늘 보임 · hint — 설명, 계정 메뉴에서 '설명 글 보기'를 끄면 사라짐
     tone — act(내가 할 일) · wait(기다리면 됨) · end(끝) · stop(멈춤) · info(보기만)
     do — start · resume · confirm · edit · files(시안 탭) · upload(파일 올리기) · send([N차 시안 보내기] 칸) · fix(수정 요청 칸) · share
   담당 팀이 보는 새 요청(요청)은 null — 위 상태 칸 ‘진행’ 한 번이 곧 작업 시작이라 상자를 안 띄움 (12-09)
   글은 한 문장에 한 줄(\n). 버튼 이름은 [대괄호], 상태 · 탭 이름은 ‘따옴표’ */
import { fmt, fmtKst, kstToday } from './dates.js';
import { statusLabel, sentRound, roundTitle, roundWord, pendingRevs } from './model.js';
import { josa } from './josa.js';
import { requesterCompletes, progressOf } from './revs.js';

const lines = (...a) => a.filter(Boolean).join('\n');

/* st = 화면 상태(요청 · 진행 · 검토 · 완료 · 보류/취소/철회), s = 저장된 상태
   work = 담당 팀 화면인지, ownerLogin = 요청자가 로그인할 수 있는 계정인지(아니면 담당 팀이 대신 확인)
   upl = 담당 팀이 파일을 올려 둔 마지막 차수(서버 results.latest) — 보낸 차수보다 크면 아직 안 보낸 파일이 있음 */
export function guideOf({ r, rv = {}, s, st, who = '', work = false, upl = 0, ownerLogin = true }) {
  const n = sentRound(r); // 보낸 차수
  const pend = pendingRevs(r); // 반영 전 수정 요청
  const title = roundTitle(n, r);
  const what = roundWord(r); // 시안 · 결과

  if (work) {
    // 요청자이기도 하면 직접, 요청자가 로그인할 수 없으면 대신 확인
    const confirmable = !r.confirmedAt && !pend && (n > 0 || s === 'done');
    const confirm = !confirmable ? [] : r.mine ? [{ do: 'confirm', label: '이대로 확정', primary: true }] : !ownerLogin ? [{ do: 'confirm', label: '요청자 대신 확정' }] : [];
    switch (s) {
      case 'withdrawn': return { tone: 'stop', title: '요청자가 철회한 요청이에요', hint: '더 할 일은 없어요.', acts: [] };
      case 'cancel': return { tone: 'stop', title: '취소한 요청이에요', text: rv.note && `까닭: ${rv.note}`, hint: '다시 하게 되면 위에서 상태를 골라 주세요.', acts: [] };
      case 'hold': {
        const started = progressOf(r, rv, s).at >= 1; // 진행까지 갔던 요청이면 보내 둔 차례(진행 · 검토)로 돌아감
        return {
          tone: 'stop', title: '보류 중이에요',
          text: rv.note && `메모: ${rv.note}`, hint: '다시 하게 되면 [다시 시작]을 눌러 주세요.',
          acts: [{ do: started ? 'resume' : 'start', label: '다시 시작', primary: true }],
        };
      }
      // 새 요청 = '지금 할 일' 상자 없음 — 위 상태 칸에서 ‘진행’을 누르면 그게 작업 시작(진행 기록 '작업 시작' · 요청자 알림)
      // 12-09 사용자: "이거 그냥 바꾸면 작업 시작했다라고 가면 되지 않아 · 예정이란 말도 헷갈린다 · 요청 예정 진행까지 너무 많아"
      case 'review': return null;
      case 'done': return r.confirmedAt
        ? { tone: 'end', title: '완료된 요청이에요', text: `${fmtKst(r.confirmedAt)} 요청자가 확정했어요.`, hint: n ? '수정 요청이 오면 다시 ‘검토’로 열리고 알림이 와요.' : '수정 요청이 오면 다시 ‘진행’으로 열리고 알림이 와요.', acts: [] }
        : { tone: 'wait', title: '완료 처리했어요. 요청자 확정을 기다려요', hint: lines('요청자 화면의 ‘확인할 일’에 계속 떠 있어요.', '확정하면 알림이 와요.'), acts: confirm };
      default: {
        // 이번에 보낼 시안 — 올려 두고 안 보낸 게 있으면 그 차수, 아니면 보낸 차수 + 1 (12-10 버튼은 [N차 시안 보내기] 하나)
        const next = roundTitle(upl > n ? upl : n + 1, r);
        const send = `${next} 보내기`;
        if (upl > n) {
          return {
            tone: 'act', title: `${next} 파일을 올렸어요. [${send}]를 눌러 주세요`,
            hint: lines('누르기 전에는 요청자에게 안 보여요.', '누르면 요청자에게 알림이 가요.'),
            acts: [{ do: 'send', label: send, primary: true }],
          };
        }
        if (pend) {
          return {
            tone: 'act', title: n ? `수정 요청 ${pend}건이 왔어요. 고친 ${josa(next, '을')} 올려 주세요` : `수정 요청 ${pend}건을 반영해 주세요`,
            hint: lines('아래 수정 요청을 보고 고친 파일을 올려요.', `다 올리면 [${send}]를 눌러 주세요. 요청자 화면 맨 위에 바로 떠요.`),
            acts: [{ do: 'files', label: '수정 요청 보기', primary: true }, { do: 'upload', label: `${next} 올리기` }],
          };
        }
        if (n > 0 && !r.confirmedAt) {
          return {
            tone: 'wait', title: `${josa(title, '을')} 보냈어요. 요청자 확정을 기다려요`,
            hint: lines('요청자가 [이대로 확정]을 누르면 저절로 완료돼요.', '고칠 곳이 있으면 수정 요청이 와요.', requesterCompletes(r) ? '' : '확정 없이 끝내야 하면 위에서 ‘완료’를 눌러 주세요.'),
            acts: [...confirm, { do: 'files', label: `${title} 보기` }],
          };
        }
        if (r.confirmedAt) return { tone: 'end', title: '요청자가 확정했어요', text: `${fmtKst(r.confirmedAt)} 확정`, acts: [] };
        if (st === 'check') {
          return {
            tone: 'wait', title: '요청자 회신을 기다리는 중이에요',
            hint: '회신을 받아 다시 작업하면 [다시 작업하기]를 눌러 주세요.',
            acts: [{ do: 'start', label: '다시 작업하기' }],
          };
        }
        if (requesterCompletes(r)) {
          return {
            tone: 'act', title: `고친 뒤 [${send}]로 알려 주세요`,
            hint: lines('고친 화면을 캡처해 붙여 넣고(Ctrl+V) 고친 곳에 표시해요.', '요청자가 [이대로 확정]을 누르면 완료돼요.'),
            acts: [{ do: 'send', label: send, primary: true }, { do: 'share', label: 'Flow 에 올릴 글 복사' }],
          };
        }
        return {
          tone: 'act', title: `작업이 끝나면 ${josa(next, '을')} 올려 보내 주세요`,
          hint: lines(`올린 파일은 [${send}]를 누르기 전에는 요청자에게 안 보여요.`, '누르면 ‘검토’가 되고 요청자에게 확정 요청이 가요.'),
          acts: [{ do: 'upload', label: `${next} 올리기`, primary: true }, { do: 'share', label: 'Flow 에 올릴 글 복사' }],
        };
      }
    }
  }

  const name = who ? `${who}님이` : '담당 팀이';
  if (r.mine) {
    const edit = { do: 'edit', label: '요청서 고치기' };
    switch (s) {
      case 'withdrawn': return { tone: 'stop', title: '철회한 요청이에요', hint: '다시 필요하면 새 요청으로 남겨 주세요.', acts: [] };
      case 'cancel': return { tone: 'stop', title: '담당 팀이 취소한 요청이에요', text: rv.note && `까닭: ${rv.note}`, hint: '궁금한 점은 피드 카드의 댓글로 물어보세요.', acts: [] };
      case 'hold': return { tone: 'stop', title: '담당 팀이 잠시 보류했어요', text: rv.note && `메모: ${rv.note}`, hint: '다시 시작하면 알림이 와요.', acts: [edit] };
      case 'review': return {
        tone: 'wait', title: '담당 팀이 작업을 시작하기 전이에요',
        text: lines(rv.start && rv.start > kstToday() ? `${fmt(rv.start)}에 시작해요.` : '', r.liveBy === 'staff' && !(rv.live || r.live) ? '완료 날짜는 담당자가 정해서 알려 드려요.' : ''),
        hint: lines('시작하면 알림이 와요.', '빠뜨린 내용이 있으면 [요청서 고치기]를 눌러 주세요.'), acts: [edit],
      };
      case 'done': return r.confirmedAt
        ? { tone: 'end', title: '완료된 요청이에요', text: `${fmtKst(r.confirmedAt)} 확정`, hint: '나중에 고칠 곳이 생기면 [수정 요청하기]를 눌러 주세요.', acts: [{ do: 'fix', label: '수정 요청하기' }] }
        : { tone: 'act', title: n ? `${josa(title, '이')} 왔어요. 확인해 주세요` : '담당 팀이 완료 처리했어요. 확인해 주세요', hint: lines('괜찮으면 [이대로 확정]을 눌러 주세요.', '고칠 곳이 있으면 [수정 요청하기]로 이미지 위에 표시해 보내요.'), acts: [{ do: 'confirm', label: '이대로 확정', primary: true }, { do: 'fix', label: '수정 요청하기' }] };
      default:
        if (pend) {
          return {
            tone: 'wait', title: `보낸 수정 요청 ${pend}건을 고치고 있어요`,
            hint: lines(`고친 ${josa(roundTitle(n + 1, r), '이')} 오면 알림이 와요.`, '더 고칠 곳이 생기면 [수정 요청 더 하기]를 눌러 주세요.'),
            acts: [{ do: 'fix', label: '수정 요청 더 하기' }, edit],
          };
        }
        if (r.confirmedAt) return { tone: 'end', title: '확정했어요', text: `${fmtKst(r.confirmedAt)} 확정`, acts: [] };
        if (n > 0) {
          return {
            tone: 'act', title: `${josa(title, '이')} 왔어요. 확인해 주세요`,
            hint: lines('괜찮으면 [이대로 확정]을 눌러 주세요. 누르면 끝나요.', '고칠 곳이 있으면 [수정 요청하기]로 이미지 위에 표시해 보내요.'),
            acts: [{ do: 'confirm', label: '이대로 확정', primary: true }, { do: 'fix', label: '수정 요청하기' }, { do: 'files', label: `${title} 보기` }],
          };
        }
        if (st === 'check') return { tone: 'act', title: '담당 팀이 회신을 기다리고 있어요', hint: '물어본 내용이 있는지 피드 카드의 댓글을 봐 주세요.', acts: [edit] };
        return { tone: 'wait', title: `${name} 작업하고 있어요`, hint: lines(`${josa(what, '이')} 오면 알림이 와요.`, '빠뜨린 내용은 [요청서 고치기]로 더해 주세요.'), acts: [edit] };
    }
  }
  return { tone: 'info', title: `${who ? who + ' 담당' : '담당 배정 전'} · ${statusLabel(st)}`, hint: lines('보기만 할 수 있어요.', '의견은 피드 카드의 댓글로 남겨 주세요.'), acts: [] };
}

export const TONE = {
  act: { label: '지금 할 일', ic: 'flag' },
  wait: { label: '지금은 기다리면 돼요', ic: 'clock' },
  end: { label: '끝난 요청', ic: 'check' },
  stop: { label: '멈춘 요청', ic: 'pause' },
  info: { label: '보기', ic: 'user' },
};
