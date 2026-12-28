# Node.js 비동기 메서드 완전 정리 (01_event_loop_order.mjs 기준)

> 대상: 이벤트 루프 실행 순서를 처음 배우는 학습자
> 핵심 한 줄: **"어떤 메서드로 등록하느냐 = 어떤 대기열(큐)에 넣느냐 = 언제 실행되느냐"**

---

## 0. 큰 그림 먼저

Node.js는 **한 번에 한 줄씩만** 실행합니다(싱글 스레드).
비동기 콜백은 바로 실행되지 않고 **대기열(큐)** 에 들어가 기다리다가, 현재 코드가 끝나면 이벤트 루프가 꺼내서 실행합니다.

대기열은 종류가 여러 개이고, **꺼내는 순서가 정해져 있습니다.**

```
 ┌─────────────────────────────────────────────┐
 │ 1. 동기 코드 (지금 실행 중인 코드 전부)        │
 ├─────────────────────────────────────────────┤
 │ 2. process.nextTick 큐                       │  ← 가장 먼저 비움
 │ 3. Promise(마이크로태스크) 큐                  │  ← 그다음 비움
 ├─────────────────────────────────────────────┤
 │ ── 이벤트 루프 한 바퀴 ──                      │
 │ 4. timers   : setTimeout / setInterval        │
 │ 5. poll     : I/O 콜백 (readFile 등)          │
 │ 6. check    : setImmediate                    │
 │    (각 콜백이 끝날 때마다 2~3번을 다시 비움)     │
 └─────────────────────────────────────────────┘
```

| 우선순위 | 종류 | 대표 메서드 |
|:---:|---|---|
| 1 | 동기 코드 | `console.log(...)` |
| 2 | nextTick 큐 | `process.nextTick(cb)` |
| 3 | 마이크로태스크 큐 | `Promise.resolve().then(cb)`, `queueMicrotask(cb)` |
| 4 | 타이머 단계 | `setTimeout(cb, ms)` |
| 5 | I/O 단계 | `fs.readFile(path, cb)` |
| 6 | check 단계 | `setImmediate(cb)` |

---

## 1. `console.log()` — 동기 코드

### 작동 원리
호출한 **그 자리에서 즉시** 실행되고 끝납니다. 대기열을 거치지 않습니다.

### 이 파일에서
```js
console.log('A 동기 시작');   // 즉시
...
console.log('B 동기 끝');     // 즉시
```
A, B는 코드를 읽는 순서 그대로 출력됩니다. **동기 코드는 항상 모든 비동기 콜백보다 먼저** 끝납니다.

---

## 2. `process.nextTick(cb)` — "새치기" 큐

### 작동 원리
콜백을 **nextTick 큐**에 넣습니다. 이 큐는 Node가 **현재 작업이 끝나자마자, 다른 어떤 큐보다 먼저** 비웁니다. Promise 큐보다도 먼저입니다.

> 이름은 "다음 tick"이지만, 실제 의미는 **"지금 하던 작업 직후, 이벤트 루프가 넘어가기 전에 실행"** 입니다.

### 이 파일에서
```js
// 2라운드 (타이머 콜백 안)
Promise.resolve().then(() => console.log('G Promise.then'));   // 코드상 먼저 적음
process.nextTick(() => console.log('F process.nextTick'));     // 코드상 나중에 적음
```
출력은 **F → G**. 코드에서는 G가 위에 있어도 nextTick 큐가 Promise 큐보다 먼저 비워지기 때문입니다.

### 활용: 우리가 "순서를 고를 수 있다"
숫자로 우선순위를 지정하는 기능은 없습니다. 대신 **어느 큐에 넣을지 고르는 것**이 곧 우선순위 설정입니다.

- "이 작업은 **Promise 로직보다도 먼저** 실행돼야 한다" → `process.nextTick`
- "이 작업은 현재 코드 직후, 보통 순서로 실행해도 된다" → `Promise.then`
- "이 작업은 I/O·타이머가 다 끝난 뒤로 미뤄도 된다" → `setImmediate`

대표적인 실무 사용처:

1. **이벤트 리스너를 붙일 시간 벌어주기**
   ```js
   function createEmitter() {
     const emitter = new EventEmitter();
     // 바로 emit 하면 호출한 쪽이 아직 .on() 을 못 붙인 상태 → 이벤트 유실
     process.nextTick(() => emitter.emit('ready'));
     return emitter;
   }
   const e = createEmitter();
   e.on('ready', () => console.log('받았다'));   // nextTick 덕분에 받을 수 있음
   ```
2. **콜백을 항상 비동기로 통일하기**: 어떤 때는 동기, 어떤 때는 비동기로 콜백이 호출되면 버그가 생깁니다. `nextTick`으로 "항상 비동기"를 보장합니다.
3. **에러를 던지거나 정리 작업을 현재 호출 스택이 풀린 직후에 처리**할 때.

### ⚠️ 주의: 남용하면 프로그램이 멈춥니다
nextTick 큐가 **완전히 빌 때까지** 다음 단계로 못 넘어갑니다. 콜백 안에서 또 nextTick을 계속 호출하면 타이머·I/O가 영원히 실행되지 못합니다(**starvation, 굶주림**).

```js
function loop() { process.nextTick(loop); }   // ❌ 이벤트 루프가 영원히 다음으로 못 감
```
그래서 "꼭 먼저 해야 하는 짧은 일"에만 쓰고, 일반적인 지연 실행에는 `setImmediate`나 `Promise`를 권장합니다.

---

## 3. `Promise.resolve().then(cb)` — 마이크로태스크

### 작동 원리
- `Promise.resolve()`는 **이미 성공 상태인 Promise**를 만듭니다.
- 여기에 `.then(cb)`를 달면 cb가 **마이크로태스크 큐**에 들어갑니다.
- 현재 동기 코드(또는 현재 콜백)가 끝나면, **이벤트 루프가 다음 단계로 가기 전에** 이 큐를 모두 비웁니다.

### 이 파일에서
```js
Promise.resolve().then(() => console.log('C Promise.then (마이크로태스크)'));
console.log('B 동기 끝');
```
코드상 `.then`이 B보다 위에 있어도 출력은 **B → C**. `.then` 콜백은 "지금 코드가 끝난 직후"에 실행되기 때문입니다.
그리고 C는 `setTimeout`의 D보다 먼저 나옵니다. **마이크로태스크는 타이머보다 우선**이기 때문입니다.

### 활용
`async/await`가 내부적으로 이 큐를 씁니다. `await` 뒤의 코드는 마이크로태스크로 이어져 실행됩니다. "Promise 체인은 타이머·I/O보다 먼저 처리된다"는 것을 알면 비동기 코드의 실행 순서를 예측할 수 있습니다.

### 참고: `queueMicrotask(cb)`
Promise 없이 **마이크로태스크 큐에 직접** 넣는 함수입니다. `Promise.resolve().then(cb)`와 거의 같은 위치(Promise 큐)에서 실행됩니다.

---

## 4. `setTimeout(cb, 0)` — 타이머

### 작동 원리
"**최소** N ms가 지난 뒤, 이벤트 루프가 **timers 단계**에 도달했을 때" 실행합니다.

- `0`은 "0ms 뒤 즉시"가 아닙니다. Node는 `0`을 `1ms`로 취급합니다.
- 동기 코드, nextTick, Promise가 모두 끝난 뒤에야 timers 단계에 갈 수 있습니다.
- 그래서 지연 시간은 "정확히 N ms"가 아니라 **"N ms 이상"** 입니다.

### 이 파일에서
```js
setTimeout(() => { /* D, E, F, G, readFile 시작 */ }, 0);
```
A, B(동기)와 C(Promise)가 모두 끝난 뒤에야 D가 실행됩니다.
또 3라운드의 `setTimeout(J, 0)`은 **다음 바퀴** timers 단계에서 실행되기 때문에 I보다 늦습니다.

### 활용
- 무거운 작업을 잠시 뒤로 미뤄 화면(또는 응답)이 먼저 처리되게 할 때
- 일정 시간 후 실행(디바운스, 재시도, 타임아웃)

---

## 5. `fs.readFile(path, cb)` — I/O 콜백

### 작동 원리
파일 읽기는 **Node의 메인 스레드가 아니라 백그라운드(libuv 스레드풀)** 에서 진행됩니다. 읽기가 끝나면 콜백이 **poll(I/O) 단계**에 들어와 실행됩니다.

- 호출한 즉시는 다음 줄로 넘어갑니다. (읽기 시작만 함)
- 완료 시점은 파일 크기·디스크 상태에 따라 달라서, **타이머 단계 다음 바퀴 이후** 에 실행됩니다.

### 이 파일에서
```js
readFile(import.meta.filename, () => {   // 이 파일 자신을 읽음
  console.log('H readFile 완료 (I/O 콜백)');
  ...
});
```
2라운드에서 읽기를 시작했고, 끝나면 3라운드(H)가 시작됩니다.
(`import.meta.filename`은 현재 `.mjs` 파일의 절대 경로입니다.)

### 활용
파일·네트워크·DB처럼 **오래 걸리는 작업을 기다리는 동안 다른 일을 계속 처리**하기 위한 구조입니다. 콜백 패턴의 출발점이고, 다음 실습(02_callback_pattern)의 주제입니다.

---

## 6. `setImmediate(cb)` — check 단계

### 작동 원리
"현재 poll(I/O) 단계가 끝나면 바로 이어지는 **check 단계**에서 실행"합니다.
이름과 달리 "즉시"가 아니라 **"I/O 처리 직후"** 입니다.

### 이 파일에서: setImmediate vs setTimeout 0
```js
// readFile 콜백 안
setTimeout(() => console.log('J setTimeout 0'), 0);     // 다음 바퀴 timers 단계
setImmediate(() => console.log('I setImmediate'));      // 지금 바퀴 check 단계
```
출력은 항상 **I → J**.
I/O 콜백(poll 단계) 다음 단계가 check이므로, 한 바퀴를 더 돌아야 하는 타이머보다 무조건 먼저입니다.

> 참고: **최상위 코드**에서 둘을 비교하면 순서가 실행 때마다 달라질 수 있습니다(타이머가 1ms 지났는지에 따라). **I/O 콜백 안에서만** 순서가 보장됩니다.

### 활용
- I/O 처리 후, 다음 바퀴 타이머보다 먼저 가볍게 실행하고 싶은 작업
- 긴 작업을 쪼개서 이벤트 루프에 숨 쉴 틈을 주기(청크 처리) — nextTick과 달리 I/O를 굶기지 않습니다.

---

## 7. 이 파일의 전체 흐름을 한눈에

```
[동기 단계]
  --- 1라운드, A, (setTimeout 등록), (then 등록), B

[마이크로태스크 비움]
  C

[이벤트 루프 1바퀴 - timers]
  D, --- 2라운드, E, (then G 등록), (nextTick F 등록), (readFile 시작)
  └ 콜백 종료 후: nextTick 큐 → F / 마이크로태스크 큐 → G

[poll - 파일 읽기 완료]
  --- 3라운드, H, (setTimeout J 등록), (setImmediate I 등록)

[check]
  I

[다음 바퀴 timers]
  J
```

---

## 8. 🤔 생각해 보기 답안

**1) `setTimeout(cb, 0)`의 0은 "0ms 뒤 반드시 실행"일까?**
아닙니다. "**최소** 1ms 뒤, 현재 코드·nextTick·Promise가 모두 끝나고 timers 단계에 도달하면 실행"입니다. 앞 작업이 길면 그만큼 더 늦어집니다.

**2) 최상위에 `process.nextTick`을 추가하면 Promise.then보다 먼저 출력될까?**
이 파일은 `.mjs`(ESM)이므로 **C(Promise)가 먼저, nextTick이 그 뒤에 나옵니다.**
- ESM은 모듈 코드 전체가 Promise 작업 안에서 실행되어, 마이크로태스크 큐가 먼저 비워집니다.
- CommonJS(`.js`)의 최상위에서는 보통 **nextTick이 먼저**입니다.
- 같은 `nextTick`도 **실행 위치(CJS 최상위 / ESM 최상위 / 콜백 안)** 에 따라 Promise와의 순서가 달라질 수 있다는 점을 직접 실험으로 확인해 보세요.

---

## 9. 한 장 요약 (암기용)

```
동기 코드  >  nextTick  >  Promise.then  >  setTimeout  >  I/O 콜백  >  setImmediate
(즉시)      (새치기)     (마이크로태스크)   (timers)      (poll)        (check)
```

- **동기 코드**는 무조건 먼저 끝난다.
- **nextTick > Promise**: 둘 다 "지금 작업 직후"지만 nextTick 큐가 먼저 비워진다. (ESM 최상위는 예외)
- **setTimeout 0 ≠ 즉시**: 타이머 단계에서 실행된다.
- **I/O 콜백 안에서는 setImmediate가 항상 setTimeout 0보다 먼저**.
- 우선순위는 숫자로 지정하는 게 아니라 **"어느 메서드(= 어느 큐)를 쓰느냐"** 로 정한다.
- `nextTick`을 재귀적으로 남발하면 이벤트 루프가 굶는다.
