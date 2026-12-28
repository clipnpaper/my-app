/*
 =====================================================================
  [비동기 10] 종합 프로젝트 — 회원가입 처리 파이프라인                        ★★★★★
 =====================================================================
  ✏️ TODO 주석 아래 "✏️ 여기에 작성" 자리에 코드를 작성하고, node 로 실행해 완성 기준과 비교하세요.
  🎯 학습 목표
    · 회원가입 register(saveDB → sendEmail → getResult) 를 실무 수준의 async 파이프라인으로 완성한다
    · 검증 실패는 즉시 중단, 가끔 실패하는 외부 서비스는 재시도(retry), 부가 작업은 allSettled 로 "일부 실패 허용"
    · 처리 결과를 객체 배열로 모아 표와 요약으로 보고한다
  📌 요구사항 (제공 : 사용자 목록, 가짜 서비스 saveDB · sendEmail · issueCoupon — 수정하지 않음)
    ① validate(user) : 이름이 비었거나 이메일에 '@' 가 없으면 Error('입력 오류 : …') throw
    ② retry(task, { retries = 3, wait = 50, label }) : task() 가 실패하면 wait × 2^(시도-1) ms 기다렸다 다시 시도
       재시도할 때마다 '  ↻ label 재시도 n/retries : 오류메시지' 출력, retries 번 모두 실패하면 마지막 오류를 throw
    ③ signup(user) : validate → await saveDB → Promise.allSettled([retry(메일 발송), issueCoupon]) → 결과 객체 return
       결과 : { 이름, 상태: '성공', id, 메일: '발송' | '실패', 쿠폰: '지급' | '실패' } — 검증 · DB 실패는 { 이름, 상태: '실패', 사유 }
    ④ 사용자 4명을 for…of 로 한 명씩 처리 ('▶ 이름 처리' 출력) → console.table → 요약 한 줄
  ▶ 실행 : node 10_signup_pipeline.mjs
  ✅ 완성 기준 (터미널 출력)
     ▶ andy 처리
       완료 : id 101 · 메일 발송 · 쿠폰 지급
     ▶ bora 처리
       ↻ 메일 재시도 1/3 : 메일 서버 응답 없음
       ↻ 메일 재시도 2/3 : 메일 서버 응답 없음
       완료 : id 102 · 메일 발송 · 쿠폰 지급
     ▶ chul 처리
       중단 : 입력 오류 : 이메일 형식 (chul.test.com)
     ▶ dami 처리
       완료 : id 103 · 메일 발송 · 쿠폰 실패
     (console.table : 4행 — 이름 · 상태 · id · 메일 · 쿠폰 · 사유)
     요약 : 가입 성공 3명 · 실패 1명 · 메일 재시도 2회 · 쿠폰 실패 1건
 =====================================================================
*/
import { setTimeout as sleep } from 'node:timers/promises';

// ── [제공] 사용자 목록과 가짜 외부 서비스 (수정하지 않음) ─────────────────────
const users = [
    { name: 'andy', email: 'andy@test.com' },
    { name: 'bora', email: 'bora@test.com' },      // 메일 서버가 처음 2번 실패
    { name: 'chul', email: 'chul.test.com' },      // 이메일 형식 오류
    { name: 'dami', email: 'dami@test.com' }       // 쿠폰 서비스 실패
];
let nextId = 101;
const failPlan = { 'bora@test.com': 2 };           // 이메일별 "앞으로 실패할 횟수"
const stats = { retries: 0 };

async function saveDB(user) {
    await sleep(50);
    return { ...user, id: nextId++ };
}
async function sendEmail(user) {
    await sleep(30);
    if (failPlan[user.email] > 0) {
        failPlan[user.email]--;
        throw new Error('메일 서버 응답 없음');
    }
    return 'sent';
}
async function issueCoupon(user) {
    await sleep(40);
    if (user.name === 'dami') throw new Error('쿠폰 재고 없음');
    return 'WELCOME-' + user.id;
}
// ────────────────────────────────────────────────────────────────────

// TODO 1 : function validate(user)
//          if (!user.name?.trim()) throw new Error('입력 오류 : 이름 없음');
//          if (!user.email.includes('@')) throw new Error('입력 오류 : 이메일 형식 (' + user.email + ')');
// ✏️ 여기에 작성
function validate(user) {
  if (!user.name?.trim()) {
    throw new Error("입력 오류 : 이름 없음");
  }
  if (!user.email.includes('@')) {
    throw new Error('입력 오류 : 이메일 형식 (' + user.email + ')');
  }
}
// TODO 2 : async function retry(task, { retries = 3, wait = 50, label = '작업' } = {})
//          for (let attempt = 1; ; attempt++) {
//              try { return await task(); }
//              catch (err) {
//                  if (attempt >= retries) throw err;
//                  console.log('  ↻ ' + label + ' 재시도 ' + attempt + '/' + retries + ' : ' + err.message);
//                  stats.retries++;
//                  await sleep(wait * 2 ** (attempt - 1));      ← 50 → 100 → 200ms (지수 백오프)
//              }
//          }
// ✏️ 여기에 작성
async function retry(task, { retries = 3, wait = 50, label = '작업' } = {}) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await task();
    } catch (err) {
      if (attempt >= retries) throw err;
      console.log('  ↻ ' + label + ' 재시도 ' + attempt + '/' + retries + ' : ' + err.message);
      stats.retries++;
      await sleep(wait * 2 ** (attempt - 1));
    }
  }
}

// TODO 3 : async function signup(user)
//          try {
//              validate(user);
//              const saved = await saveDB(user);
//              const [mail, coupon] = await Promise.allSettled([
//                  retry(() => sendEmail(saved), { label: '메일' }),
//                  issueCoupon(saved)
//              ]);
//              return { 이름: user.name, 상태: '성공', id: saved.id,
//                       메일: mail.status === 'fulfilled' ? '발송' : '실패', 쿠폰: coupon.status === 'fulfilled' ? '지급' : '실패' };
//          } catch (err) {
//              return { 이름: user.name, 상태: '실패', 사유: err.message };
//          }
// ✏️ 여기에 작성
async function signup(user) {
  try {
    validate(user);
    const saved = await saveDB(user);
    const [mail, coupon] = await Promise.allSettled([
      retry(() => sendEmail(saved), { label: '메일' }),
      issueCoupon(saved)
    ]);
    return {
      이름: user.name, 상태: '성공', id: saved.id,
      메일: mail.status === 'fulfilled' ? '발송' : '실패',
      쿠폰: coupon.status === 'fulfilled' ? '지급' : '실패'
    };
  } catch (err) {
    return { 이름: user.name, 상태: '실패', 사유: err.message };
  }
}

// TODO 4: [실행] const results = [];
//          for (const user of users) {
//              console.log('▶ ' + user.name + ' 처리');
//              const r = await signup(user);
//              console.log(r.상태 === '성공' ? '  완료 : id ' + r.id + ' · 메일 ' + r.메일 + ' · 쿠폰 ' + r.쿠폰 : '  중단 : ' + r.사유);
//              results.push(r);
//          }
//          console.table(results);
//          '요약 : 가입 성공 n명 · 실패 n명 · 메일 재시도 n회 · 쿠폰 실패 n건'  (filter 로 개수 세기, 재시도는 stats.retries)
// ✏️ 여기에 작성
const results = [];
for (const user of users) {
  console.log('▶ ' + user.name + ' 처리');
  const r = await signup(user);
  console.log(r.상태 === '성공' ? '  완료 : id ' + r.id + ' · 메일 ' + r.메일 + ' · 쿠폰 ' + r.쿠폰 : '  중단 : ' + r.사유);
  results.push(r);
}
console.table(results);
const okCount = results.filter(r => r.상태 === '성공').length;
const failCount = results.filter(r => r.상태 === '실패').length;
const couponFail = results.filter(r => r.쿠폰 === '실패').length;
console.log('요약 : 가입 성공 ' + okCount + '명 · 실패 ' + failCount + '명 · 메일 재시도 ' + stats.retries + '회 · 쿠폰 실패 ' + couponFail + '건');

// 🤔 생각해 보기
//   1) retry(sendEmail(saved)) 처럼 함수가 아닌 Promise 를 넘기면 재시도가 왜 동작하지 않을까?
//   2) 사용자가 10,000명이라면 for…of(한 명씩) 와 Promise.all(전부 동시에) 모두 문제가 있다. 어떻게 처리하면 좋을까?
// ✏️ 1) sendEmail(saved) 는 호출 즉시 실행되어 이미 하나의 Promise 가 된 값이다. retry 는 그 결과(성공/실패가 확정된 같은 Promise)를
//       다시 await 할 뿐이라 매번 같은 결과가 나온다. 재시도하려면 "호출할 때마다 새 작업을 시작하는 함수" (() => sendEmail(saved)) 를 넘겨야 한다.
// ✏️ 2) 한 명씩은 너무 느리고, 전부 동시에는 DB·외부 API 에 부하가 몰리고 메모리·소켓이 고갈된다. 동시성 제한(예: 10~50개 단위 묶음 처리,
//       워커 풀/p-limit 같은 큐)으로 일정 개수만 동시에 돌리고, allSettled 로 실패를 개별 수집하며 필요하면 재시도·배치 분할을 함께 쓴다.
