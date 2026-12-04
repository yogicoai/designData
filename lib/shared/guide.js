/* '지금 할 일' — 보는 사람(담당 팀 · 요청자 · 그 밖의 직원)과 요청의 단계에 따라 한 줄 + 버튼 (2026-12-02, 12-04 상태 6개에 맞춰 다시 씀)
   돌려주는 값: { tone, title, text?, hint?, acts: [{ do, label, primary? }], note? }
     text — 사실(까닭 · 날짜 · 메모), 늘 보임 · hint — 설명, 계정 메뉴에서 '설명 글 보기'를 끄면 사라짐
     tone — act(내가 할 일) · wait(기다리면 됨) · end(끝) · stop(멈춤) · info(보기만)
     note — 담당 팀 진행률 칸을 같이 보임
   글은 한 문장에 한 줄(\n). 버튼 이름은 [대괄호], 상태 · 탭 이름은 ‘따옴표’ */
import { fmt, fmtKst } from './dates.js';
import { statusLabel } from './model.js';
import { requesterCompletes, progressOf } from './revs.js';

const lines = (...a) => a.filter(Boolean).join('\n');

/* st = 화면 상태(요청 · 예정 · 진행 · 검토 · 완료 · 보류/취소/철회), s = 저장된 상태
   work = 담당 팀 화면인지, ownerLogin = 요청자가 로그인할 수 있는 계정인지(아니면 담당 팀이 대신 확인)
   nextFix = 고친 파일이 들어갈 다음 차수 — 최신 완성본을 보고 남긴 수정 요청이 반영 전일 때만, 아니면 0 (서버 results.target 과 같은 규칙) */
export function guideOf({ r, rv = {}, s, st, who = '', work = false, nextFix = 0, ownerLogin = true }) {
  const v = r.revs || {};
  const wait = (v.open || 0) + (v.doing || 0); // 담당 팀이 반영할 수정 요청
  const fixed = v.done || 0; // 반영했고 요청자 확인 전인 수정 요청
  const round = r.results?.round || 0;
  const sent = round > 0 || !!r.reported?.at; // 완성본 · 완료 보고를 보낸 적 있음
  const sentLabel = round ? `${round}차 완성본을` : '완료 보고를';
  const confirmable = !r.confirmedAt && !wait && !fixed && (sent || s === 'done');
  const talk = (label) => ({ do: 'talk', label });

  if (work) {
    // 요청자이기도 하면 직접, 요청자가 로그인할 수 없으면 대신 확인
    const confirm = !confirmable ? [] : r.mine ? [{ do: 'confirm', label: '확인 완료', primary: true }] : !ownerLogin ? [{ do: 'confirm', label: '요청자 대신 확인 완료' }] : [];
    switch (s) {
      case 'withdrawn': return { tone: 'stop', title: '요청자가 철회한 요청이에요', hint: '더 할 일은 없어요.', acts: [] };
      case 'cancel': return { tone: 'stop', title: '취소한 요청이에요', text: rv.note && `까닭: ${rv.note}`, hint: '다시 하게 되면 위에서 상태를 골라 주세요.', acts: [] };
      case 'hold': {
        const started = progressOf(r, rv, s).at >= 2;
        return {
          tone: 'stop', title: '보류 중이에요',
          text: rv.note && `메모: ${rv.note}`, hint: '다시 하게 되면 버튼이나 위의 상태를 눌러 주세요.',
          acts: started ? [{ do: 'resume', label: '다시 시작', primary: true }] : [{ do: 'start', label: '작업 시작', primary: true }, { do: 'ack', label: '‘예정’으로' }],
        };
      }
      case 'review':
        if (st === 'review') {
          return {
            tone: 'act', title: '새 요청이에요. 읽고 [확인했어요]를 눌러 주세요',
            hint: lines('누르면 ‘예정’이 되고 요청자에게 알림이 가요.', '바로 시작할 수 있으면 [작업 시작]을 눌러도 돼요.'),
            acts: [{ do: 'ack', label: '확인했어요', primary: true }, { do: 'start', label: '작업 시작' }, talk('요청자에게 물어보기')],
          };
        }
        return {
          tone: 'act', title: rv.start ? `${fmt(rv.start)}에 시작하기로 했어요` : '시작할 때 [작업 시작]을 눌러 주세요',
          hint: '누르면 ‘진행’이 되고 요청자에게 알림이 가요.',
          acts: [{ do: 'start', label: '작업 시작', primary: true }, talk('요청자에게 물어보기')],
        };
      case 'done': return r.confirmedAt
        ? { tone: 'end', title: '완료된 요청이에요', text: `${fmtKst(r.confirmedAt)} 요청자가 확인했어요.`, hint: '수정 요청이 오면 저절로 ‘진행’으로 돌아가고 알림이 와요.', acts: [] }
        : { tone: 'wait', title: '완료했어요. 요청자 확인을 기다려요', hint: lines('요청자 화면의 ‘확인할 일’에 계속 떠 있어요.', '확인하면 알림이 와요.'), acts: confirm };
      default:
        if (wait) {
          return {
            tone: 'act', title: `수정 요청 ${wait}건을 반영해 주세요`, note: true,
            hint: lines(
              '[수정 시작] → 고친 파일 올리기 → [반영 완료] 순서로 눌러 주세요.',
              nextFix ? `고친 파일은 ${nextFix}차 완성본으로 따로 모이고, ${nextFix - 1}차는 그대로 남아요.` : round ? `고친 파일은 ${round}차 완성본에 더해져요.` : '고친 파일은 1차 완성본으로 올라가요.',
            ),
            acts: [{ do: 'revs', label: '수정 요청 보기', primary: true }, { do: 'upload', label: nextFix ? `${nextFix}차 완성본 올리기` : '고친 완성본 올리기' }],
          };
        }
        if (fixed) {
          return {
            tone: 'wait', title: `수정 요청 ${fixed}건을 반영했어요. 요청자 확인을 기다려요`, note: true,
            hint: '요청자가 [확인 완료]나 [다시 수정 요청]을 누르면 알림이 와요.',
            acts: [{ do: 'revs', label: '반영한 내용 보기' }],
          };
        }
        if (st === 'check' && sent) {
          return {
            tone: 'wait', title: `${sentLabel} 보냈어요. 요청자 확인을 기다려요`, note: true,
            hint: lines('요청자가 [확인 완료]를 누르면 저절로 완료돼요.', requesterCompletes(r) ? '' : '확인 없이 끝내야 하면 위에서 ‘완료’를 눌러 주세요.'),
            acts: [...confirm, { do: 'upload', label: '완성본 더 올리기' }, { do: 'report', label: '고친 곳 알리기' }],
          };
        }
        if (st === 'check') {
          return {
            tone: 'wait', title: '요청자 확인 · 회신을 기다리는 중이에요', note: true,
            hint: '회신을 받아 다시 작업하면 [다시 작업하기]를 눌러 주세요.',
            acts: [{ do: 'start', label: '다시 작업하기' }, talk('댓글 남기기')],
          };
        }
        if (sent) {
          return {
            tone: 'act', title: '다시 작업하고 있어요', note: true,
            hint: '완성본이나 완료 보고를 새로 올리면 저절로 ‘검토’가 돼요.',
            acts: [{ do: 'upload', label: '완성본 올리기', primary: true }, { do: 'report', label: '고친 곳 알리기' }],
          };
        }
        if (requesterCompletes(r)) {
          return {
            tone: 'act', title: '고친 뒤 [고친 곳 알리기]로 보내 주세요', note: true,
            hint: lines('고친 화면을 캡처해 붙여 넣고(Ctrl+V) 고친 곳에 표시해요.', '요청자가 [확인 완료]를 누르면 완료돼요.'),
            acts: [{ do: 'report', label: '고친 곳 알리기', primary: true }, { do: 'upload', label: '완성본 올리기' }, { do: 'share', label: 'Flow 에 올릴 글 복사' }],
          };
        }
        return {
          tone: 'act', title: '작업이 끝나면 완성본을 올려 주세요', note: true,
          hint: '올리면 저절로 ‘검토’가 되고 요청자에게 확인 요청이 가요.',
          acts: [{ do: 'upload', label: '완성본 올리기', primary: true }, { do: 'share', label: 'Flow 에 올릴 글 복사' }],
        };
    }
  }

  const name = who ? `${who}님이` : '담당 팀이';
  if (r.mine) {
    switch (s) {
      case 'withdrawn': return { tone: 'stop', title: '철회한 요청이에요', hint: '다시 필요하면 새 요청으로 남겨 주세요.', acts: [] };
      case 'cancel': return { tone: 'stop', title: '담당 팀이 취소한 요청이에요', text: rv.note && `까닭: ${rv.note}`, hint: '궁금한 점은 댓글로 물어보세요.', acts: [talk('댓글로 묻기')] };
      case 'hold': return { tone: 'stop', title: '담당 팀이 잠시 보류했어요', text: rv.note && `메모: ${rv.note}`, hint: '다시 시작하면 알림이 와요.', acts: [talk('댓글로 묻기')] };
      case 'review':
        if (st === 'review') return { tone: 'wait', title: '담당 팀이 아직 확인하기 전이에요', hint: lines('확인하면 알림이 와요.', '빠뜨린 내용이 있으면 [요청서 고치기]를 눌러 주세요.'), acts: [{ do: 'edit', label: '요청서 고치기' }] };
        return { tone: 'wait', title: `${name} 확인했어요`, text: rv.start ? `${fmt(rv.start)}에 시작할 예정이에요.` : '곧 작업을 시작해요.', hint: '바꿀 내용이 있으면 시작하기 전에 고쳐 주세요.', acts: [{ do: 'edit', label: '요청서 고치기' }, talk('댓글 남기기')] };
      case 'done': return r.confirmedAt
        ? { tone: 'end', title: '완료된 요청이에요', text: `${fmtKst(r.confirmedAt)} 확인 완료`, hint: '나중에 고칠 곳이 생기면 [수정 요청하기]를 눌러 주세요.', acts: [{ do: 'fix', label: '수정 요청하기' }] }
        : { tone: 'act', title: '담당 팀이 완료했어요. 결과를 확인해 주세요', hint: lines('괜찮으면 [확인 완료]를 눌러 주세요.', '고칠 곳이 있으면 [수정 요청하기]로 이미지 위에 표시해 보내요.'), acts: [{ do: 'confirm', label: '확인 완료', primary: true }, { do: 'fix', label: '수정 요청하기' }] };
      default:
        if (fixed) return { tone: 'act', title: `수정 요청 ${fixed}건이 반영됐어요. 확인해 주세요`, hint: '고친 내용을 보고 [확인 완료]나 [다시 수정 요청]을 눌러 주세요.', acts: [{ do: 'revs', label: '반영된 내용 보기', primary: true }] };
        if (wait) return { tone: 'wait', title: v.doing ? `보낸 수정 요청 ${wait}건을 고치고 있어요` : `보낸 수정 요청 ${wait}건을 담당 팀이 곧 확인해요`, hint: '반영되면 알림이 와요.', acts: [{ do: 'fix', label: '수정 요청 더 하기' }] };
        if (r.confirmedAt) return { tone: 'end', title: '확인 완료했어요', text: `${fmtKst(r.confirmedAt)} 확인`, acts: [] };
        if (st === 'check' && sent) {
          return {
            tone: 'act', title: `${round ? '완성본이 올라왔어요' : '담당 팀이 고친 곳을 알려 왔어요'}. 확인해 주세요`,
            hint: lines('괜찮으면 [확인 완료]를 눌러 주세요. 누르면 끝나요.', '고칠 곳이 있으면 [수정 요청하기]로 이미지 위에 표시해 보내요.'),
            acts: [{ do: 'confirm', label: '확인 완료', primary: true }, { do: 'files', label: round ? '완성본 보기' : '완료 보고 보기' }, { do: 'fix', label: '수정 요청하기' }],
          };
        }
        if (st === 'check') return { tone: 'act', title: '담당 팀이 확인 · 회신을 기다리고 있어요', hint: '물어본 내용이 있는지 댓글을 봐 주세요.', acts: [{ do: 'talk', label: '댓글 보기', primary: true }] };
        return { tone: 'wait', title: `${name} ${sent ? '다시 ' : ''}작업하고 있어요`, hint: lines('완성본이 올라오면 알림이 와요.', '더 보낼 자료나 궁금한 점은 댓글로 남겨 주세요.'), acts: [talk('댓글 남기기')] };
    }
  }
  return { tone: 'info', title: `${who ? who + ' 담당' : '담당 배정 전'} · ${statusLabel(st)}`, hint: lines('보기만 할 수 있어요.', '의견이나 자료는 댓글로 남겨 주세요.'), acts: [talk('댓글 남기기')] };
}

export const TONE = {
  act: { label: '지금 할 일', ic: 'flag' },
  wait: { label: '지금은 기다리면 돼요', ic: 'clock' },
  end: { label: '끝난 요청', ic: 'check' },
  stop: { label: '멈춘 요청', ic: 'pause' },
  info: { label: '보기', ic: 'user' },
};
