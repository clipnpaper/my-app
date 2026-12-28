/*
 =====================================================================
  [비동기 06] async / await — Promise 를 동기 코드처럼 읽기                   ★★★☆☆
 =====================================================================
  📘 강사용 : 정답 코드 + 💡 해설 주석 + ✍️ 생각해 보기 답 + ⚠️ 자주 하는 실수
  🎯 학습 목표
    · async 함수는 항상 Promise 를 반환하고, return 값은 이행 값 · throw 는 거부가 됨을 확인한다
    · await 는 Promise 가 끝날 때까지 "그 async 함수 안에서만" 기다린다 (프로그램 전체가 멈추지 않음)
    · try / catch / finally 로 비동기 오류를 동기 코드처럼 처리한다
    · ES 모듈(.mjs)의 최상위 await, 그리고 forEach 안의 await 함정을 이해한다
  📌 요구사항
    ① myName() 은 100ms 뒤 'andy' 로 이행 · async showName() 이 await 로 받아 출력하고 return
       console.log(showName()) 의 결과(Promise)와 이후 출력 순서 확인
    ② async 함수의 반환값 : return 1 → 이행된 Promise, throw → 거부된 Promise 확인
    ③ countOneToFive() : for…of + await sleep(200) 으로 1 ~ 5 를 0.2초마다 출력 후 '완료'
    ④ try / catch / finally : await myWork('doing') 의 오류를 잡아 출력
    ⑤ forEach 안의 await 는 기다려 주지 않는다 → '반복 끝' 이 먼저, 결과는 끝난 순서(바나나 50ms → 사과 150ms)
       for…of 로 고치면 배열 순서대로 하나씩 기다린 뒤 '반복 끝'
    ⑥ ①~⑤ 는 파일 최상위에서 await 로 하나씩 순서대로 실행한다
  ▶ 실행 : node 06_async_await.mjs
  ✅ 완성 기준 (터미널 출력 · 약 2초)
     showName() 의 반환값 : Promise { <pending> }
     이름 : andy
     await 로 받은 값 : andy
     async 반환 : Promise { 1 } / 거부 처리 : 비동기 오류
     1 / 5 (0.2초 대기)
     2 / 5 (0.2초 대기)
     3 / 5 (0.2초 대기)
     4 / 5 (0.2초 대기)
     5 / 5 (0.2초 대기)
     완료
     catch : 게임 불가능
     finally : 정리 완료
     forEach : 반복 끝
     forEach : 바나나
     forEach : 사과
     for…of : 사과
     for…of : 바나나
     for…of : 반복 끝
 =====================================================================
*/
import { inspect } from 'node:util';
import { setTimeout as sleep } from 'node:timers/promises';   // Node 내장 : ms 뒤 이행되는 Promise 를 주는 setTimeout

const myName = () => sleep(100, 'andy');                       // sleep(ms, 값) → ms 뒤 값으로 이행
const myWork = work => (work === 'done' ? Promise.resolve('게임 가능') : Promise.reject(new Error('게임 불가능')));
const fruits = ['사과', '바나나'];
const fetchFruit = name => sleep(name === '사과' ? 150 : 50, name);   // 사과가 더 오래 걸림

// TODO 1 : async function showName() { const name = await myName(); console.log('이름 : ' + name); return name; }
// 💡 async : 이 함수는 항상 Promise 를 반환한다
// 💡 await : 오른쪽 Promise 가 끝날 때까지 이 함수의 실행을 잠시 멈추고, 이행 값을 꺼내 준다.
//            멈춘 동안 이벤트 루프는 다른 일을 계속 처리한다 (블로킹 아님)
async function showName() {
    const name = await myName();
    console.log('이름 : ' + name);
    return name;                       // return 값 → 반환된 Promise 의 이행 값
}

// TODO 2 : async function countOneToFive() — for (const n of [1, 2, 3, 4, 5]) { await sleep(200); console.log(n + ' / 5 (0.2초 대기)'); }  끝나면 '완료'
// 💡 Node 내장 timers/promises 의 setTimeout 을 sleep 으로 사용. for…of 안의 await 는 한 번에 하나씩 차례로 기다린다
async function countOneToFive() {
    for (const n of [1, 2, 3, 4, 5]) {
        await sleep(200);
        console.log(n + ' / 5 (0.2초 대기)');
    }
    console.log('완료');
}

// TODO 3 : async function tryWork() — try { const v = await myWork('doing'); console.log('결과 : ' + v); }
//                                     catch (err) { console.log('catch : ' + err.message); }
//                                     finally { console.log('finally : 정리 완료'); }
// 💡 await 한 Promise 가 거부되면 그 자리에서 throw 된 것처럼 동작한다 → 일반 try / catch 로 잡는다
async function tryWork() {
    try {
        const v = await myWork('doing');
        console.log('결과 : ' + v);                 // 실행되지 않음
    } catch (err) {
        console.log('catch : ' + err.message);
    } finally {
        console.log('finally : 정리 완료');
    }
}

// TODO 4 : async function forEachTrap() — fruits.forEach(async name => console.log('forEach : ' + await fetchFruit(name)));
//                                        console.log('forEach : 반복 끝');   그 뒤 await sleep(200);  (결과가 다 나올 때까지 잠시 기다림)
//          async function forOfFix()   — for (const name of fruits) console.log('for…of : ' + await fetchFruit(name));
//                                        console.log('for…of : 반복 끝');
// 💡 forEach 는 콜백이 돌려주는 Promise 를 기다리지 않는다 → 반복은 즉시 끝나 '반복 끝' 이 먼저 나오고,
//    결과는 배열 순서가 아니라 "먼저 끝난 순서" (바나나 50ms → 사과 150ms)
async function forEachTrap() {
    fruits.forEach(async name => console.log('forEach : ' + await fetchFruit(name)));
    console.log('forEach : 반복 끝');
    await sleep(200);
}
// 💡 순서대로 기다려야 하면 for…of + await. (서로 기다릴 필요가 없으면 Promise.all — 실습 07)
async function forOfFix() {
    for (const name of fruits) {
        console.log('for…of : ' + await fetchFruit(name));
    }
    console.log('for…of : 반복 끝');
}

// TODO 5 : [실행] 파일 최상위에서 await 사용 (.mjs 는 최상위 await 가능)
//          ① const promise = showName();   console.log('showName() 의 반환값 : ' + inspect(promise));
//             const result = await promise;  console.log('await 로 받은 값 : ' + result);
//          ② const one = (async () => 1)();  const bad = (async () => { throw new Error('비동기 오류'); })();
//             console.log('async 반환 : ' + inspect(one) + ' / 거부 처리 : ' + await bad.catch(e => e.message));
//          ③ await countOneToFive();   ④ await tryWork();   ⑤ await forEachTrap();  await forOfFix();
// 💡 showName() 을 await 없이 부르면 결과 대신 pending Promise 를 받는다
const promise = showName();
console.log('showName() 의 반환값 : ' + inspect(promise));
// 💡 값이 필요하면 await. 같은 Promise 를 await 하므로 showName 이 두 번 실행되지 않는다
const result = await promise;
console.log('await 로 받은 값 : ' + result);

// 💡 async 함수 = Promise 를 만드는 함수. return 1 → Promise { 1 },  throw → 거부된 Promise
const one = (async () => 1)();
const bad = (async () => { throw new Error('비동기 오류'); })();
console.log('async 반환 : ' + inspect(one) + ' / 거부 처리 : ' + await bad.catch(e => e.message));

await countOneToFive();
await tryWork();
await forEachTrap();
await forOfFix();