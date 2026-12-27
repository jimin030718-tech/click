# CLICK Phase 16–17A 최종 개발 보고서

**실제 웹사이트에서 카카오 로그인과 Helium 기획 1회까지 성공했다. NB3 호출은 0회이며 신규 포스터가 없어 자동 생성 디자인 품질은 미평가 상태다.** 저장된 기획은 검증기 수정 후 오프라인에서만 재검사했다.

작업 브랜치는 `feature/phase16-live-integration`, 기준 main은 `663a3d2199ee1b134dca78997324806f390580bb`다. [지민이 개발 재개 및 Preview 설정](PHASE17_HANDOFF.md)에 실행과 자료 전달 절차를 정리했다.

|단계|확인한 범위|남은 확인|
|---|---|---|
|16|#31·#32의 실험을 이어 실제 /creative 생성 경로에 15C 기획·검증 연결. 자연어 예문 32건 통과. Mock 브라우저에서 새로고침 복구, 결과 표시, PNG 저장, 편집기 진입 확인|실제 이미지에서 문구와 구도 확인|
|16B|Private Blob 없이 개발 PC에서 로컬 파일과 SQLite 사용. 인증·소유권·예산·중복 키 검사 유지. 운영 DB 격리와 배포 환경 차단 검사 통과|실제 Preview 계정 간 파일 차단 확인|
|17A|fal 경유 Helium 응답 수신 후 검증 실패. 오류 4개 → 0개는 저장 응답 재검사 결과|NB3 전송·신규 렌더링·실제 분리·객체 재생성 모두 0회|

## Phase 16B · 로컬 보관

로컬 개발 서버의 주소는 [http://localhost:3000/creative](http://localhost:3000/creative)다. 아래 Phase 16 기록의 3416 서버는 중지했다. 3416은 저장 예시 체험에 사용했고 카카오 콘솔 등록 여부는 확인하지 못했다. 기존 3000번에서 Auth.js가 반환하는 콜백 주소와 전용 Chrome의 실제 카카오 로그인 성공을 모두 확인했다.

## 로컬 실행

1. Node.js 24에서 저장소 루트에 있는 기존 .env.local을 유지한다. AUTH_SECRET, AUTH_KAKAO_ID, AUTH_KAKAO_SECRET, FAL_KEY가 필요하다. 카카오 개발자 콘솔에서 해당 앱의 카카오 로그인 Redirect URI에 http://localhost:3000/api/auth/callback/kakao 를 등록한다. 다른 주소로 임의 변경하면 콜백이 실패할 수 있다.
2. 아래 명령으로 **생성 한도 0회**인 조회용 개발 서버를 시작한다. 기존 3000번 서버가 실행 중이면 중복 실행하지 않는다.

~~~powershell
node lib/ai/creative/localStudio.mjs
~~~

3. http://localhost:3000/login?callbackUrl=/creative 에서 카카오로 로그인한다. 이번 시연은 사용자가 전용 Chrome에서 로그인한 뒤 그 세션의 회원번호 한 개를 Git 제외 경로 .tmp-creative-local/owner.txt에 등록했다. 파일이 없으면 .env.local의 CLICK_CREATIVE_ALLOWED_USERS에 본인 카카오 숫자 회원번호 하나를 넣어도 된다. 본인 번호는 로그인한 브라우저의 /api/auth/session 에서 user.id로 확인할 수 있다. 세션 원문은 공유하지 않는다. 설정 변경 후에는 서버를 재시작한다.
4. 이번 한 건에 사용한 실행 옵션은 `node lib/ai/creative/localStudio.mjs --one`이다. 이 장부에는 이미 한 건이 있어 재시작하거나 날짜가 바뀌어도 새 예약이 거절된다. 장부를 삭제하거나 초기화하지 않는다. 다음 유료 실험은 별도 승인 후 새 요청 범위를 정한다.

## 저장 방식과 안전장치

- 실행기가 자식 프로세스에만 CLICK_CREATIVE_STORAGE=local, CLICK_CREATIVE_MODE=development, CLICK_CREATIVE_ENGINE=15c를 지정한다. AUTH_URL과 AI_ALLOWED_ORIGINS는 http://localhost:3000 으로 고정한다. DATABASE_URL과 DATABASE_URL_UNPOOLED는 둘 다 빈 값으로 덮어써 카카오 로그인 시 users 갱신과 ai_usage 기록을 방지한다. 원래 환경 파일은 바꾸지 않는다.
- 로컬 모드는 NODE_ENV=development이고 Vercel 표시와 DB 주소가 없을 때만 허용한다. Preview, Production, next start와 설정이 섞이면 비활성화한다. 일반 서비스의 Private Blob과 PostgreSQL 경로는 유지한다.
- --one은 CLICK_CREATIVE_DAILY_GENERATE=1, CLICK_CREATIVE_DAILY_SPLIT=0, CLICK_CREATIVE_DAILY_TEXT=0, CLICK_CREATIVE_DAILY_USD=0.25로 설정한다. CLICK_CREATIVE_LOCAL_ONCE=yes는 장부 전체에서 최초 한 건만 예약한다. 기획비 미확인 또는 $0.05 초과 시 이미지 접수를 중단한다. 공급자 과금 상한 보장은 없다.
- service/local.ts가 .tmp-creative-local/jobs.sqlite에 작업 상태와 비용을 기록한다. BEGIN IMMEDIATE로 예약과 완료 처리를 직렬화하고 중복 키·소유자·한국 날짜별 사용량을 확인한다. 프로젝트별 UUID 디렉터리에 원본 poster.png, preview.webp, project.json과 기존 편집 자료를 저장한다. 요청 결과는 기존 jobs와 files API에서 로그인·소유권을 확인한 뒤 전달한다. 로컬 디스크 파일에는 PC 계정의 접근 권한이 적용되므로 해당 폴더 자체를 공유하지 않는다.
- CLICK_CREATIVE_LOCAL_AUDIT=yes는 전용 로컬 시연에서만 기획 원문과 보정 기록, 전송 직전 문안, 응답 사용량을 보관한다. 감사 JSON은 파일 API의 공개 대상이 아니다. 보관 기한이 지나도 로컬에는 운영 Cron이 없어 후속 정리 시점까지 파일이 남을 수 있다. 이번 실패 기록은 별도로 보존했다.

## 17A 최초 실제 요청 결과

사용자가 로그인한 전용 창에서 /creative의 자연어 입력창과 동의 체크박스, 포스터 만들기 버튼을 사용했다. 별도 수동 기획은 추가하지 않았다.

> 우리 카페에서 생딸기라떼를 판매하고 있어. 가격은 6500원이고, 매장 입구에 붙일 건데 전문 디자이너가 만든 것처럼 감각적이고 독창적인 포스터로 만들어줘.

상품명은 생딸기라떼, 가격은 6,500원으로 고정됐다. [Helium 단가](https://openrouter.ai/google/gemini-helium)는 백만 토큰당 입력 $1.50과 출력 $7.50, [NB3 공시 단가](https://fal.ai/models/google/nano-banana-3/api)는 입력 $1.764, 텍스트·추론 출력 $8.823, 이미지 출력 $35.294였다. 과거 2K 이미지 평균과 기획 예상액을 합쳐 약 $0.14로 추산했다.

|단계|실제 결과|
|---|---|
|허용 계정·예약|본인 1명, $0.25 예약 한 건|
|fal Helium|HTTP 200, 입력 1,022·출력 943 토큰, 합계 1,965|
|검증|예약부터 실패 기록까지 7.003초. 내부 검증에서 중단해 웹 POST는 502 반환|
|실제 정산|fal 응답 기준 $0.0086055, 장부 failed|
|NB3·분리·재생성|각 0회. 실제 전송 문안·원본 PNG·결과 화면 없음|

세 후보는 마블링과 타이포그래피의 결합, 딸기 씨앗 패턴, 잎 실루엣이다. 1안은 상단 획을 선명하게 하고 하단 획을 흐름에 섞어 입구에서 읽히도록 하며, 진홍색 가격을 여백에 배치한다. D3와 15B-2처럼 글자와 배경의 관계를 의도하고 15B-1의 분리된 가격 처리에서 벗어날 가능성이 있다. 실제 렌더링이 없어 한글 완성도, 사진 통합, 색 대비, 위계, 가격 가독성에 점수를 매기지 않았다.

기존 검사에서 `cream-white` 색상은 크림 재료로, `without adding … ingredients`는 추가 지시로, `breaks free of`는 무료 행사로 해석됐다. `milk-stained Hangul`을 보정한 뒤 원문 아이디어와 달라졌다는 검사도 실패했다. 이후 색상과 글자 비유, 추가 금지 목록 및 구도 표현에 한정해 검증기를 수정했다. 저장된 응답을 외부 통신 없이 재검사한 결과 이슈 0개, 미전송 후보 2,025바이트다. 추가 유료 요청은 하지 않았다. 다음 단계에서 실제 렌더링에 앞서 과육 형태·층 표현 등 미확인 조리 상태가 남는지 확인한다.

- [실제 입력 화면](../../../.tmp-creative-local/input.png)
- [실제 기획·검증·사용량](../../../.tmp-creative-local/actual17.json)
- [수정 후 오프라인 검증 및 미전송 후보](../../../.tmp-creative-local/offline-review17.json)

최종 회귀 검사는 715건 중 701건 통과, 실패 0건, 별도 PostgreSQL 시험 DB가 필요한 14건 생략이다. TypeScript, webpack 프로덕션 빌드, git diff --check도 통과했다. 로컬 전체 경로의 이미지 저장·미리보기·다운로드·편집 진입은 가짜 공급자로 검증했고, 실서비스에서는 이미지 요청 전에 중단됐다.

위 자료는 별도 전달 ZIP에만 있다. Git에는 포함하지 않는다.

## Phase 16 · 기존 서비스 통합

- app/creative/page.tsx가 실행 환경과 서버 스위치 일치 여부를 확인한다. 실제 화면은 전용 저장소·DB·fal 설정이 있고 카카오로 로그인한 허용 계정에만 열린다.
- 비활성 또는 권한 없는 화면은 Creative다. 개발용 PosterPreview는 /api/creative-preview와 저장 예시를 쓰고 별도 로컬 실험 스위치가 있다. LayerCreative는 mockAction과 탭 저장소를 쓴다. 배포 환경에는 로컬 실험 API가 없다. 실제 요청 실패가 이 경로로 전환되지는 않는다.
- 실제 CreativeStudio는 기존 입력창에서 메모, 직접 쓴 문구, 선택 사진·로고, 동의, 중복 방지 키를 multipart로 POST /api/creative/jobs에 보낸다. 서버가 출처·인증·허용 계정·입력을 확인한 뒤 ai_usage에 사용자별 횟수와 전체 일일 예산을 예약한다.

### 기획과 사실 검증

이전에는 service/input.ts에서 행사와 여러 금액을 일괄 보류하고 service/generate.ts에서 campaign.mjs를 호출했다. 이제 service/index.ts에서 서비스 기본 기획기로 liveCampaign.mjs를 연결한다. CLICK_CREATIVE_ENGINE=legacy로 바꾸고 서버를 재시작하면 기존 입력 규칙과 campaign으로 돌아간다. 요청 도중에 엔진을 바꾸거나 자동 재호출하지 않는다.

brief.mjs가 원문에서 상품과 가까운 가격을 묶고 한글 금액을 정규화한다. 목적, 행사, 필수·제외 문구, 재료 사전 일치 항목, 디자인 선호와 창작 범위를 구분한다. 사진·로고 유무는 기획에 포함하고 파일은 이미지 모델에만 전달한다. ‘물냉면 9천원’은 물냉면과 9,000원, ‘이번 주말 아메리카노 50% 할인’은 상품명·기간·할인 문구로 고정한다. ‘포장 주문 시 2000원 할인’만 있으면 상품을 확인한다. 불명확한 여러 가격은 예약 전에 직접 문구를 요청한다. 직접 문구는 사용자가 지정한 별도 원문이다.

상품명 확정이 어려우면 단일 기획 요청 안에서 연속된 원문 일부를 추출하고 대조한다. 가격과 조건은 모델이 결정하는 필드에서 제외했다. 추가 필드는 거절하고 이미지에 쓸 영문 구절의 숫자·주장·재료를 검사한다. 정규식과 사전 기반이므로 낯선 메뉴, 복합 기간·수량, 조사·부정문을 오해할 수 있다. 문구가 중요한 경우 직접 입력하고 완성본을 확대해 확인한다. 이미지 속 실제 문자까지 검증하는 OCR은 없다.

### 디자인과 전송

direction15Core.mjs는 실험과 서비스가 공유하는 15C 시스템 지시·후보 스키마·검증 코드다. 로컬 폴더, 고정 목록, 시드, run15C는 phase15C.mjs에 남겼다. fal 경유 Helium 한 번으로 세 콘셉트의 차이와 위험·수정 방향을 비교한다. 선택한 조형 원리가 영문 지시문에 남는지, 맞춤 한글 획·상품 사진·배경·가격 관계를 검사한다. 가격이 없으면 가격 지시를 요구하지 않는다. 색이나 획의 비유와 실제 재료를 구분해 국소 보정하며 검증 실패 시 이미지 접수 전에 중단한다. 완성 문안은 4096바이트 이내다.

D1·D2·D3·15B-1·15B-2 원본을 축소해 대조하고 D3와 15B-2의 prompt.json을 읽었다. D1의 꽃 장식, D2의 재질 중심 글자, 15B-1의 수평 분할과 비교하면 D3는 글자 주변 여백과 가격까지 같은 흐름으로 묶고 15B-2는 비대칭 무게로 상품과 글자를 연결한다. 기존 평가 D3 90, 15B-1 77, 15B-2 88은 이번 엔진의 실측 점수가 아니다. 카탈로그 213건과 기존 검수 기록의 44건·5개 그룹·6개 설계 원칙을 확인했다. 로드 실패 4건과 외부 원본은 재검수하지 않았다. 외부 이미지는 보내지 않는다.

### 결과와 편집

기존 deliver가 문구를 비공개 프로젝트에 저장한 뒤 fal 대기열에 NB3 3대4, 2K, 한 장을 제출한다. 첨부가 있으면 edit 모델로 보낸다. GET jobs/[id]가 상태를 확인하고 완료 처리 권한을 얻어 결과를 내려받는다. 크기와 비율을 검사한 뒤 poster.png와 preview.webp를 보관한다. 연결이 끊기면 status의 진행 작업이나 최근 목록에서 복구한다. 새로고침 시 이미 끝난 작업은 목록에서 다시 연다. 브라우저를 닫은 동안 계속 마무리해 주는 별도 작업자는 없다.

소유자만 files 경로에서 원본을 받는다. 상품명·가격 확인 후 PNG 저장이 가능하다. CreativeEditor에서 추가 동의 후 객체 분리를 실행한다. 성공하면 ObjectCanvas에서 이동·크기·회전·투명도·숨김·비교·되돌리기 및 편집본 저장이 가능하다. 가격·상품명 재생성은 지원하는 분리 객체에 한한다. 복수 가격 각각의 독립 편집은 보장하지 않는다. 분리 실패 시 원본을 유지한다. 개발용 영역 수정은 실제 서비스의 대체 경로로 연결하지 않았다. 보관은 최대 7일·최근 5개이며 자동 정리는 별도 설정이 필요하다.

## 무료 재검증

~~~powershell
node_modules/.bin/tsc.cmd --noEmit
npm.cmd run build
$tests = git ls-files --cached --others --exclude-standard -- '*.test.ts' '*.test.mjs'
node --import ./lib/ai/creative/loader.mjs --test --test-concurrency=4 $tests
git diff --check
~~~

최종 수치는 위 17A 검사 결과를 따른다. 자연어 32건에는 상품이나 금액이 모호할 때 보완 안내를 요청하는 경우도 포함한다.

브라우저에서는 개발 화면에 테스트 중에만 CreativeStudio를 표시하고 기존 서비스 함수에 메모리 장부·저장소·가짜 fal을 연결했다. 저장된 15C 기획과 15B-2 이미지를 사용했고 화면에 예시임을 표시했다. 실제 계정이나 저장소에는 접근하지 않았다. 1440·768·390px 모두 입력, 진행 중 새로고침, 원본 PNG 바이트 일치, 편집기 진입, 가로 넘침 검사를 통과했다. 캡처는 .tmp-phase16/{폭}-input.png, -result.png, -edit.png에 있다. 이후 결과·편집 안내 문구를 다듬었다. 분리·글자 변경·편집본 저장은 자동화 테스트의 가짜 응답으로 검사했다.
