# CLICK Phase 9 인수인계 · 2026-12-23

## 현재 상태

작업 트리는 click의 fix/creative-api-errors다. fetch 이후 HEAD와 origin/main은 856d225였다. PR #22에는 0345789까지의 작업, PR #23에는 studio 심미성 실험과 진단이 들어 있다. 기존 backup/phase8-before-sync는 0345789다. 추가 병합이나 브랜치 변경은 없었다. 변경은 lib/ai/creative 내부에만 있다. 856d225에서 별도 worktree를 만들면 수정 전 상태를 재현할 수 있다. 현재 미커밋 파일과 reference, .tmp-press, .tmp-phase8, .tmp-phase9 등 무시된 자료는 Git 복구 대상에 포함되지 않으므로 삭제하지 않는다. 특히 raw PNG와 사용 기록, lock 파일은 보존한다.

[로컬 증빙 보고서](../../../.tmp-phase9/report.html)에 실제 Helium 기획, 3개 후보와 선정 사유, 검증 결과, Nano Banana 3 최종 프롬프트, 원본 PNG, 이전 유사 사례와의 비교, 분리 및 캔버스 스크린샷이 있다. 브라우저에서 로컬 HTML을 연다. 저장 자료는 Git에 포함하지 않는다.

## 무료로 다시 보기

저장소 루트의 새 PowerShell에서 실행한다. 이미 실행 중이면 http://127.0.0.1:3199/creative 로 접속한다.

~~~powershell
$env:CLICK_PHASE9="review"
npm.cmd run dev -- --hostname 127.0.0.1 --port 3199
~~~

1. 생딸기라떼 6500원 홍보 포스터 만들어 줘. 를 마침표까지 입력한다. 표시 문구는 비우고 사진을 붙이지 않는다.
2. 저장한 포스터 열기 → 저장한 객체 열기 → 저장한 분리 결과 재검증을 누른다. 서버가 동일 요청의 파일을 확인하며 외부 전송과 유료 편집을 차단한다.
3. 가격을 선택하고 드래그하거나 크기를 변경한다. 비교, 되돌리기, 숨김, 표시, 회전, 삭제와 PNG 저장을 확인한다. 원본으로 돌아가기 전에 변경 결과를 내려받는다. 객체 편집 이력은 탭 안에서만 유지된다.
4. B와 C는 아래의 문장으로 원본만 복원할 수 있다. 저장된 분리 결과가 없으면 새 호출 없이 중단한다.

## 새 라이브 시연

새 유료 요청은 별도 승인 후 실행한다. FAL_KEY는 저장소 루트 .env.local에만 둔다. 다음은 서버 시작 예시이며 승인 수치는 기본 0이다. 한도는 이 작업 폴더의 기존 작업까지 포함하는 누적 슬롯이다. 이미 생성 3개, 분리 1개를 소진했으므로 현재 기록을 보존한 채 별도 검증 작업 폴더를 마련하거나 다음 승인 단위의 한도 관리 기능을 먼저 설계한다. 잠금 파일 삭제로 재호출하지 않는다.

~~~powershell
$env:CLICK_AI_MODE="live"
$env:CLICK_PHASE7="live"
$env:CLICK_PHASE9="live"
$env:CLICK_P9_GENERATE="0"
$env:CLICK_P9_SPLIT="0"
$env:CLICK_P9_EDIT="0"
npm.cmd run dev -- --hostname 127.0.0.1 --port 3199
~~~

주소는 검토 모드와 같다. 새 요청 → 선택적 사진과 로고 → 외부 전송 동의 → 포스터 만들기 → 문구 확인과 원본 저장 → 객체 분리 → 분리 시작 → 객체 선택 → 수정 요청 → 후보 검토와 적용 → 편집 PNG 저장 순이다. 영역 수정은 원본 화면에서 한다. 동일 결과를 라이브 서버에서 불러올 때는 개발자 설정의 복원 선택을 사용한다. 저장된 분리가 있으면 다시 검증한다. 라이브에서는 무료 예시로 대체하지 않는다. 서버 메모리 원본은 최대 12개, 30분이다.

## 실제 검증

|입력|기획 USD|생성 USD|관찰|
|---|---:|---:|---|
|생딸기라떼 6500원 홍보 포스터 만들어 줘.|0.0121665|0.136187757|벽에 드리운 그림자와 비대칭 구도. 제목은 선명하나 기존 붓글씨보다 개성이 약하다.|
|떡볶이 5500원 포스터 만들어 줘.|0.0118035|0.125857815|두꺼운 글자와 음식의 접점이 좋다. 참깨와 파의 실제 사용 여부는 확인이 필요하다.|
|크루아상 4200원 포스터 만들어 줘.|0.010689|0.144492018|단면의 결을 배경 경계에 반복했다. 가격과 제목은 읽히지만 레터링은 평이하다.|

Chrome에서 새 문장을 직접 입력했다. 각 결과는 1752×2336이고 상품명·가격이 맞으며 추가 슬로건이 없다. A만 분리 1회, USD 0.36818745. 합계는 fal 응답 기준 USD 0.80938404다. 사전 추정은 USD 0.5~1.5였다. 직접 Google, 실제 상품 사진 전송, 자동 재시도, AI 객체 수정은 0회다. 실제 상품 동일성·상업 품질 승인은 남아 있다. 이전 Phase 6 딸기라떼는 유사 상품이며 동일 입력의 대조군이 아니다.

분리 HTTP 200 이후 최초 검증이 배경 투명으로 실패했다. 이 시점에서 추가 유료 호출을 중단했다. 원래 응답의 순서는 사실상 빈 장식, 상품과 그림자, 제목, 가격, 배경이었다. 원시 PNG의 파일명은 요청 순서에 따른 이름이므로 검토에는 rechecked-registered-*.png만 쓴다. 유일한 완전 불투명 배경이 마지막인 경우에만 첫 위치로 옮긴다. 재검증 후 알파 8 미만의 잡음을 없애고 동일한 검사를 반복한다. 평균 오차 0.00387955, 큰 차이 비율 0. 네 객체를 편집기로 전달했다. 그림자는 상품과 함께 움직인다. 실제 AI 수정 전후 비교는 없다.

## 구조와 남은 위험

- studio의 live.mjs → livePlan.ts에서 원장 근거 불일치와 문장 속 주장을 같은 fact 오류로 표시했다. HTTP 200과 5190ms만으로 팀원 당시의 정확한 필드는 확정할 수 없다. relaxed는 일부 근거, 상품명, 레이아웃 문제를 경고로 바꾼다. 가격과 프로모션 등은 계속 보호한다. /creative의 previewServer.mjs → campaign.mjs는 별도의 검증을 쓰며 relaxed와 무관하다.
- facts.mjs의 표현 판정과 문제 문장 보정을 공유한다. strict studio 실패 시 로컬 .tmp-phase9/studio에 민감 문자열을 일부 가린 기획과 필드·사유를 저장한다. /creative는 요청별 helium.json, review.json, direction.json, prompt.json, usage.json을 사용한다. 원문은 개인 정보를 포함할 수 있어 외부 공유하지 않는다. A에서 물방울 지시를 제외했고 B와 C에서 잘못 제외했던 cream 색상과 shadows fall 표현을 후속 회귀 테스트에 추가했다. 보정 후 재생성하지 않았다.
- studioDirection.mjs와 referenceKnowledge.mjs의 선별된 외부 디자인 원리를 사용한다. 213개 원본을 외부 전송하지 않는다. 전체 카탈로그를 새로 분석하지 않았다. 짧은 문장의 제목·가격과 직접 지정 문구를 분리한다. 일반 구어체에서는 같은 기획 응답에서 제목을 추출해 원문 포함 여부를 검사한다. 복수 가격·행사 조건은 직접 입력이 필요하다. 이 추가 경로는 오프라인 테스트로 검증했다.
- posterParts.mjs와 transport.mjs가 분리·재합성 검사를 담당한다. ObjectCanvas.tsx는 EditorCanvas와 PosterMoveable의 이미지 슬롯을 사용한다. 기존 전체 DesignFlowState를 요구해 제한된 어댑터로 연결했다. A 담당자와 이미지 슬롯 전용 인터페이스를 합의해야 한다. 기존 EditorStep, PosterArtwork, exportPoster, types/poster, 인증과 DB는 변경하지 않았다. PNG는 원본 비율을 유지해 별도 합성한다. AI 레터링은 이미지다.
- 상품·로고 재생성은 보호를 위해 제한한다. 부분 수정은 기존 maskedEdit.mjs의 마스크 외부 픽셀 보호를 사용한다. 객체 후보는 원본 위치와 알파를 검사하고 미리보기 후 적용한다. 사람의 가격·문구·잔상·경계 검수가 필요하다. OCR, 의미 중복 검사, 배경 복원 품질과 복수 연속 재생성은 미완료다. 분리 전체가 기준 미달이면 원본 저장 및 영역 수정으로 돌아간다. 부분 레이어 자동 구제는 구현하지 않았다.
- Gemini 후속 담당은 비식별 로그 오판 분류, 메뉴별 타이포그래피 평가 기준, 후보 비교 프롬프트와 회귀 사례 독립 리뷰를 권장한다. Codex 담당은 전송·검증·브라우저 회귀다. 동일 파일을 동시에 편집하지 않는다.
- Vercel Preview는 현재 라우트에서 차단된다. 팀 승인 뒤 별도 Preview 환경에 Vercel 접근 보호와 앱 인증, 요청자별 결과 소유권 검사, 원자적 사용량·비용 제한 및 요청 ID 중복 방지, 비공개 객체 저장소와 만료 정책, 장시간 작업 큐를 먼저 도입한다. 테스트용 fal 키는 서버 전용으로 관리한다. 무단 호출·재시도·타인 결과 접근 차단을 검증한 후 별도 PR 및 배포 승인을 받는다. 로컬 파일과 메모리 제한은 다중 서버에서 유효하지 않다.

## 검사 명령

~~~powershell
node --import ./lib/ai/creative/loader.mjs --test lib/ai/creative/phase9.test.mjs lib/ai/creative/campaign.test.mjs lib/ai/creative/facts.test.mjs lib/ai/creative/aesthetic.test.mjs lib/ai/creative/layeredArt.test.mjs lib/ai/creative/maskedEdit.test.mjs
node --import ./lib/ai/creative/loader.mjs --test lib/ai/*.test.ts templates/final/*.test.ts lib/ai/creative/*.test.mjs lib/ai/creative/press/*.test.mjs
node_modules/.bin/tsc.cmd --noEmit
npm.cmd run build
~~~

선택 52건, 전체 457건 통과. 선택 검사는 전체에 포함된다. TypeScript 및 webpack 빌드 통과. 브라우저 외부 연결 차단 중 일부 외부 스타일 링크 로딩 실패가 있어 실제 원격 웹폰트 적용 여부는 확인하지 못했다.
