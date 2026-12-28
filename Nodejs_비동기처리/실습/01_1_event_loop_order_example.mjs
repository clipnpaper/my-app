/*
 =====================================================================
  [비동기 01-1] 실행 순서 예제 — "주문 처리 시스템"으로 이해하는 이벤트 루프   ★☆☆☆☆
 =====================================================================
  01_event_loop_order.mjs 와 같은 구조를 주문 처리 시스템에 빗대어 만든 완성 예제입니다.

  🛒 비유
    · 주문 서버의 메인 스레드는 한 번에 한 가지 일만 한다         → 싱글 스레드
    · 주문 요청을 받자마자 바로 처리하는 일                       → 동기 코드
    · "지금 처리 끝나면 곧바로 실행" 하는 후속 작업(알림/로그)    → nextTick / Promise(마이크로태스크)
    · "잠시 후 실행" 예약 작업(결제 대기 만료 확인)               → setTimeout (타이머)
    · DB/파일 시스템에 맡긴 일(재고 조회)                         → readFile (I/O)
    · 주문 처리 후 마무리 작업(배송 대기열 등록)                  → setImmediate (check 단계)

  🎯 학습 목표
    · 코드에 적은 순서와 출력 순서가 다른 이유를 주문 처리 흐름으로 설명할 수 있다
    · 우선순위 : 동기 코드 → process.nextTick → Promise(마이크로태스크) → 타이머 → I/O → setImmediate

  ▶ 실행 : node 01_1_event_loop_order_example.mjs
  ✅ 예상 출력
     --- 1라운드 : 주문 접수 (최상위 코드) ---
     A 주문 접수 시작
     B 주문 접수 끝
     C 주문 확인 알림 발송 (Promise.then, 마이크로태스크)
     D 결제 대기 만료 확인 (setTimeout 0, 타이머)
     --- 2라운드 : 주문 검증 중 (타이머 콜백 안) ---
     E 주문 금액 검증 (콜백 안의 동기 코드)
     F 긴급 : 재고 부족 경고! (process.nextTick)
     G 주문 로그 기록 (Promise.then)
     --- 3라운드 : 재고 조회 결과 도착 (I/O 콜백 안) ---
     H 재고 조회 완료 (readFile 콜백)
     I 배송 대기열 등록 (setImmediate, check 단계)
     J 다음 주문 만료 확인 (setTimeout 0, 다음 바퀴 타이머)
 =====================================================================
*/
import { readFile } from 'node:fs';

// ── 주문 처리 시스템 상태 ─────────────────────────────────────────
const inventory = { 키보드: 5 };           // 재고 (남은 수량)
const orderQueue = [];                     // 주문 처리 큐

class OutOfStockError extends Error {
  constructor(item, want, left) {
    super(`${item} 재고 부족 (요청 ${want}개 / 남은 수량 ${left}개)`);
    this.name = 'OutOfStockError';
  }
}

// 큐 맨 앞 주문을 꺼내 재고를 차감한다. 실패하면 예외를 던진다.
function processNextOrder() {
  const order = orderQueue.shift();
  if (!order) throw new Error('처리할 주문이 없습니다 (큐 비어 있음)');
  const left = inventory[order.item];
  if (left === undefined) throw new Error(`존재하지 않는 상품: ${order.item}`);
  if (!Number.isInteger(order.qty) || order.qty <= 0) throw new RangeError(`잘못된 수량: ${order.qty}`);
  if (order.qty > left) throw new OutOfStockError(order.item, order.qty, left);
  inventory[order.item] = left - order.qty;
  return order;
}
const status = () => `[재고 ${inventory.키보드}개 | 큐 크기 ${orderQueue.length}]`;

console.log('--- 1라운드 : 주문 접수 (최상위 코드) ---');

// 1) 동기 : 주문 요청을 받자마자 큐에 넣는다
console.log('A 주문 접수 시작', status());
orderQueue.push({ id: 1, item: '키보드', qty: 3 });
orderQueue.push({ id: 2, item: '키보드', qty: 4 });   // 재고(2개 남음)보다 많아서 실패할 주문

// 2) 타이머 : "0ms 뒤에 실행" 예약 — 하지만 지금 하던 일이 모두 끝나야 실행된다
setTimeout(() => {
  console.log('D 결제 대기 만료 확인 (setTimeout 0, 타이머)', status());
  console.log('--- 2라운드 : 주문 검증 중 (타이머 콜백 안) ---');

  // 동기 코드 : 1번 주문 처리 (재고 5 → 2)
  try {
    const o = processNextOrder();
    console.log(`E 주문 #${o.id} 금액 검증 및 재고 차감 완료 (콜백 안의 동기 코드)`, status());
  } catch (err) {
    console.error('E 주문 처리 실패:', err.message);
  }

  // Promise 를 먼저 적었지만... (거부되어도 .catch 로 처리한다)
  Promise.resolve()
    .then(() => console.log('G 주문 로그 기록 (Promise.then)', status()))
    .catch((err) => console.error('G 로그 기록 실패:', err.message));

  // nextTick 은 아래에 적었어도 Promise 보다 먼저 실행된다 (긴급 처리가 우선)
  process.nextTick(() => {
    try {
      processNextOrder();                         // 2번 주문: 4개 요청 > 2개 남음 → 예외
    } catch (err) {
      if (err instanceof OutOfStockError) {
        console.log('F 긴급 : 재고 부족 경고! (process.nextTick) →', err.message, status());
      } else {
        console.error('F 알 수 없는 오류:', err);
      }
    }
  });

  // I/O : 파일 시스템(OS)에 재고 조회를 맡긴다 — 이 파일 자신을 읽는다
  readFile(import.meta.filename, (err) => {
    if (err) {                                    // I/O 오류는 콜백 첫 인자로 온다
      console.error('H 재고 조회 실패:', err.message);
      return;
    }
    console.log('--- 3라운드 : 재고 조회 결과 도착 (I/O 콜백 안) ---');
    console.log('H 재고 조회 완료 (readFile 콜백)', status());

    // timeout 을 먼저 적었지만, I/O 콜백 직후에는 check 단계(setImmediate)가 먼저 온다
    setTimeout(() => console.log('J 다음 주문 만료 확인 (setTimeout 0, 다음 바퀴 타이머)', status()), 0);
    setImmediate(() => console.log('I 배송 대기열 등록 (setImmediate, check 단계)', status()));
  });
}, 0);

// 3) 마이크로태스크 : 현재 작업이 끝나자마자 바로 알림을 발송한다 (타이머보다 우선)
Promise.resolve()
  .then(() => console.log('C 주문 확인 알림 발송 (Promise.then, 마이크로태스크)', status()))
  .catch((err) => console.error('C 알림 발송 실패:', err.message));

// 4) 동기 : 최상위 코드의 마지막 줄 — 여기까지 끝나야 비동기 콜백들이 실행된다
console.log('B 주문 접수 끝', status());

// 처리하지 못한 거부/예외가 서버를 조용히 죽이지 않도록 마지막 안전망
process.on('unhandledRejection', (reason) => console.error('처리되지 않은 Promise 거부:', reason));

// 🤔 생각해 보기
//   1) 출력 순서가 A → B → C → D 인 이유는? (코드는 A → D 등록 → C 등록 → B 순으로 적혀 있다)
//   2) 2라운드에서 Promise 를 먼저 적었는데 nextTick(F) 이 G 보다 먼저 나오는 이유는?
//   3) 3라운드에서 setTimeout 을 먼저 적었는데 setImmediate(I) 가 J 보다 먼저 나오는 이유는?
//
// ✏️ 1) 동기 코드(A, B)가 먼저 끝나야 하고, 그 직후 마이크로태스크(C)가 실행되며, 타이머(D)는 그 다음 이벤트 루프 바퀴의 timers 단계에서 실행된다.
// ✏️ 2) nextTick 큐는 Promise 큐보다 우선순위가 높아서, 현재 작업이 끝나면 nextTick → Promise 순으로 비운다.
// ✏️ 3) I/O 콜백(poll 단계) 다음 단계가 check(setImmediate) 이고, timers 단계는 그다음 바퀴에 온다.
