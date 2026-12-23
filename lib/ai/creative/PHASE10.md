# CLICK Phase 10A 가격 객체 AI 재생성 · 2026-12-23

## 현재 상태: 부분 완료 (실제 호출 승인 대기)

구현과 mock 검증은 끝났다. **실제 fal 가격 수정은 0회**라서 새 글자의 품질·정확도와 실제 비용은 확인되지 않았다.
브랜치는 `feature/phase10a-price-edit`, 기준은 main `43d2c62`다. 이 PC에는 Phase 9 저장 데이터가 없으므로 아래 1번으로 출발점부터 만든다.

|경로|방식|모델 요청|승인 변수|예상 비용|
|---|---|---|---|---|
|A 가격 객체 재생성|분리된 가격 이미지만 새로 만들고 원래 상자에 맞춤|NB3 edit, 1K, `background=transparent`, `output_format=png`|`CLICK_P10_PRICE`|약 $0.04~0.08|
|B 영역 수정|포스터의 가격 자리만 다시 그리고 마스크 밖은 원본 픽셀로 합성|NB3 edit, 2K, `mask_url`|`CLICK_P10_REGION`|약 $0.09~0.15|

- 승인 변수는 기본 0, 최대 1이다. A와 B는 승인이 따로이며 자동 재시도와 자동 전환은 없다.
- B는 가격 객체가 없거나, 잔상이 의심되거나, A의 승인 1회를 이미 쓴 경우에만 서버가 허용한다.
- 비용은 추정치이고 상한이 아니다. A는 [fal 공식 단가](https://fal.ai/models/google/nano-banana-3/edit)와 문서 예시 토큰 수로 계산했고, B는 Phase 7 실제 수정 $0.0922와 Phase 9 생성 평균 $0.1355를 근거로 했다. 실제 값은 `usage.json`의 `falCostUSD`에 남는다.

## 1. 출발점 만들기: 포스터 1장 + 분리 1회 (유료, 합계 약 $0.5~0.6)

Phase 9 실측은 기획 약 $0.012, 생성 $0.126~0.144, 분리 $0.368이다. `FAL_KEY`는 저장소 루트의 `.env.local`에만 둔다. 저장소 루트의 PowerShell에서 실행한다.

~~~powershell
$env:CLICK_AI_MODE="live"
$env:CLICK_PHASE7="live"
$env:CLICK_PHASE9="live"
$env:CLICK_P9_GENERATE="1"
$env:CLICK_P9_SPLIT="1"
$env:CLICK_P9_EDIT="0"
$env:CLICK_P10_PRICE="0"
$env:CLICK_P10_REGION="0"
npm.cmd run dev -- --hostname 127.0.0.1 --port 3199
~~~

1. http://127.0.0.1:3199/creative 를 연다. 첫 화면에 "라이브 · 유료 AI 제작"이 보여야 한다.
2. `생딸기라떼 6500원 홍보 포스터 만들어 줘.` 를 마침표까지 입력한다. 표시 문구와 사진·로고는 비운다.
3. 동의에 체크하고 **포스터 만들기**를 한 번 누른다. 상품명과 `6,500원`이 맞는지 본다. 틀렸으면 분리하지 말고 멈춘다.
4. **객체 분리** → 동의 → **분리 시작**. 배경·주요 상품·상품명·가격이 나오는지 본다. 장식이 따로 나올 수도 있다.
5. 가격을 숨겨 이전 글자가 남지 않는지 보고, 터미널에서 Ctrl+C로 서버를 끈다.

결과 위치(해시는 요청마다 다르다):

- `.tmp-phase9/generate-<해시>/`: `result.png` 포스터, `helium.json`, `prompt.json`, `usage.json`
- `.tmp-phase9/split-<해시>/`: `registered-*.png` 검증된 레이어, `composite.png` 재합성, `metrics.json`, `usage.json`
- `.tmp-phase9/generate0.lock`, `split0.lock`: 사용한 승인. **지우지 않는다.**

레이어 좌표는 응답을 재검증할 때 PNG에서 다시 계산한다. `registered-*.png` 이전 이름의 원시 PNG는 모델이 준 순서라 역할이 틀릴 수 있다.

## 2. 가격 수정 1회 (유료, 약 $0.04~0.08)

1번의 생성·분리 승인을 0으로 되돌리고 가격만 1로 연다. 저장된 포스터와 분리를 다시 읽으므로 그 비용은 다시 들지 않는다.

~~~powershell
$env:CLICK_AI_MODE="live"
$env:CLICK_PHASE7="live"
$env:CLICK_PHASE9="live"
$env:CLICK_P9_GENERATE="0"
$env:CLICK_P9_SPLIT="0"
$env:CLICK_P9_EDIT="0"
$env:CLICK_P10_PRICE="1"
$env:CLICK_P10_REGION="0"
npm.cmd run dev -- --hostname 127.0.0.1 --port 3199
~~~

1. 1번과 **똑같은 문장**을 입력한다. **개발자 설정 → 동일 요청 포스터 복원**과 동의에 체크하고 **포스터 만들기**를 누른다. 저장본만 읽는다.
2. **객체 분리** → 동의 → **분리 시작**. "추가 호출 0회" 안내를 확인한다.
3. **가격** 선택 → 새 가격 `8500` → **무료 사전 검사 · 예상 비용 보기**. 여기까지 무료다.
4. 숨긴 자리 그림에 이전 가격이 남아 있지 않은지 본다.
5. 동의 → **가격만 다시 만들기**를 한 번 누른다. 이때만 유료 호출 1회가 나간다.
6. 수정 전/후를 비교하고 숫자를 직접 확인한 뒤 **확인하고 적용** 또는 **취소**를 누른다.
7. 이동·숨김·삭제·되돌리기를 확인하고 **편집 PNG 저장**을 누른다.

결과는 `.tmp-phase10/price-<해시>/`에 저장된다.

- `comparison.png` 전·후·가격 숨김, `comparison-price.png` 가격 확대 비교
- `before.png`, `after.png`, `hidden.png`, `difference.png`, `candidate.png` 새 가격 객체, `model.png` 모델 원본
- `report.json` 픽셀 차이·잔상·글자 인식 결과, `scene.json` 작업 버전·좌표·레이어 해시, `usage.json` 실제 비용

같은 가격을 다시 요청하면 `model.png`를 재검사만 하고 `rechecked-*`로 저장한다. `CLICK_PHASE9="review"`에서도 저장된 가격 결과를 무료로 다시 볼 수 있다.
서버가 보관하는 작업은 30분이면 만료된다. 만료되면 1~2단계로 다시 복원한다.

## 3. A가 안 될 때

- **응답이 왔지만 검사에서 실패**: 오류 문구와 `model.png`를 먼저 본다. 검사 코드 문제라면 고친 뒤 같은 요청으로 무료 재검사할 수 있다.
- **영역 수정(B)**: 별도로 승인할 때만 2번 설정에서 `CLICK_P10_PRICE="0"`, `CLICK_P10_REGION="1"`로 서버를 다시 연다. 가격 패널의 **영역 수정 화면으로 이동**을 쓴다. 결과는 `.tmp-phase10/region-<해시>/`에 저장되며 가격이 독립 객체로 남지 않는다.
- **분리 자체가 실패해 가격 객체가 없을 때**: 가격 패널이 없으므로 원본 화면의 기존 부분 수정을 쓴다. 승인 변수는 `CLICK_P9_EDIT`이고 이 경로에는 OCR과 비교 PNG가 없다.
- 승인을 쓴 뒤 재호출이 필요하면 잠금 파일을 지우지 말고 승인 한도를 어떻게 늘릴지 먼저 정한다.

## 구현

- `priceEdit.mjs`: 가격 해석, 사전 검사, 모델 입력, 새 글자를 원래 상자에 맞추기, 전후 합성과 보고서
- `priceProof.mjs`: 장면 합성, 영역 밖 픽셀 비교, 잔상 검사, Windows OCR, 비교 이미지
- `phase10Slots.mjs`: A·B 승인 슬롯, 중복 차단, 저장 응답 재사용
- `PricePanel.tsx`, `costs.ts`: 가격 패널과 예상 비용
- `previewServer.mjs`(`priceCheck`, `price`, 영역 수정의 `route=price`), `transport.mjs`(비율·추론·시간 옵션), `ObjectCanvas.tsx`, `PosterPreview.tsx`, `PosterCanvas.tsx`, `poster.module.css`

가격 상자의 크기를 바꾸지 않으므로 ID, 좌표, 크기, 회전 값이 그대로 유지된다. 브라우저는 새 가격과 객체 상태만 보내고 레이어 이미지는 서버의 분리 원본을 쓴다. NB3 분리, 배경 재정렬, 재합성 검증과 일반 템플릿 편집기는 바꾸지 않았다.

## 검사의 한계

- 경로 A의 "밖 픽셀 0"은 화면에 보이는 배치에서 **가격 객체가 차지한 사각형** 기준이다. 서버(sharp) 합성으로 계산하며 브라우저가 저장한 PNG를 다시 검사하지는 않는다.
- 자릿수가 크게 달라지면 원래 상자에 맞추느라 글자가 작아질 수 있다. 크기 변화가 15%를 넘으면 경고하고 절반보다 작아지면 실패 처리한다.
- 잔상 검사는 색과 윤곽을 비교하는 보조 판정이다. 배경 무늬에 따라 놓치거나 잘못 의심할 수 있다.
- OCR은 숫자가 정확히 같을 때만 "숫자 일치"다. 장식 글자는 읽지 못할 수 있고 그때는 "사람 확인 필요"로 표시한다. 일치해도 적용 전에 직접 확인해야 한다.
- 가격이 두 개 이상인 포스터는 지원하지 않는다. 객체 편집 이력은 브라우저 탭 안에서만 유지된다.

## 검증 기록

- 자동 테스트 469건 통과(기존 457 + Phase 10 신규 12), TypeScript, `npm.cmd run build` 통과
- 가짜 fal 응답과 합성 도형 포스터로 Chrome에서 확인: 사전 검사, 1회 호출, 전후 보기, 취소, 저장 결과 재검사, 적용, 드래그, 숨김, 회전, 삭제, 되돌리기, PNG 저장, 영역 수정과 적용. 390px에서 가로 넘침 없음
- 유료 API 호출 0회

~~~powershell
node --import ./lib/ai/creative/loader.mjs --test lib/ai/creative/phase10.test.mjs
~~~

`press` 테스트에는 HANDOFF.md의 의존성·글꼴 설치가 먼저 필요하다.

## 다음 작업

1번과 2번을 실제로 실행해 가격 정확도, 잔상, 글자 스타일, 실제 비용을 확인한다. 그 결과가 나오기 전에는 Phase 10A를 완료로 처리하지 않는다.
