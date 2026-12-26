# 지민이 개발 재개 안내 · CLICK Phase 17A

[최종 보고서](PHASE16.md)와 별도 전달 ZIP을 함께 확인한다. **추가 유료 호출은 보류 중이다.** 현재 저장된 것은 기획과 미전송 문안이다. 실제 신규 이미지와 디자인 점수는 없다.

## 1. 코드와 자료 준비

- 브랜치 `feature/phase16-live-integration`을 사용한다. 현재 작업 폴더에 변경이 있다면 별도 작업 복사본을 준비한다.
- Node.js 24에서 검증했다. 서버가 내장 node:sqlite를 사용한다. 저장소 루트에서 처음 한 번 `npm.cmd install`을 실행한다. 전체 테스트에 필요한 글꼴과 별도 의존성은 [press 안내](press/README.md)를 참고한다.
- 별도 전달물은 `.tmp-phase17-handoff/CLICK-Phase17A-Local-Evidence.zip`이다. 빈 폴더에 풀어 README와 SHA256SUMS.txt를 확인한다. 숨김 폴더 구조를 보존하고 기존 작업 폴더 위에 풀지 않는다. 이전 비교 자료가 필요하면 `.tmp-phase15/CLICK-Phase15-Handoff.zip`도 별도로 받는다. 두 ZIP은 Git에 없다.
- 로그인 자료와 DB 파일은 받지 않는다. 카카오 앱과 fal 권한은 팀 관리자가 별도로 제공해야 한다.

## 2. 로컬 PC에서 유료 생성 없이 확인하기

~~~powershell
notepad.exe .env.local
node lib/ai/creative/localStudio.mjs
~~~

1. 루트 .env.local에 AUTH_SECRET, AUTH_KAKAO_ID, AUTH_KAKAO_SECRET, FAL_KEY를 준비한다. 카카오 앱의 REST API 키와 활성화된 Client Secret을 사용한다. 실행기는 조회 모드에도 네 값의 존재를 확인한다. 환경 파일을 커밋하지 않는다.
2. 카카오 개발자 콘솔의 해당 앱에 웹 도메인 http://localhost:3000 과 Redirect URI http://localhost:3000/api/auth/callback/kakao 를 등록한다. 3416은 이전 예시 체험 포트다. 이번 실로그인은 3000에서 확인했다.
3. http://localhost:3000/login?callbackUrl=/creative 에서 로그인한다. 허용 번호가 없으면 예시 화면으로 연결된다. 본인 브라우저에서 /api/auth/session 의 user.id를 확인해 .env.local의 CLICK_CREATIVE_ALLOWED_USERS에 본인 숫자 회원번호 하나만 적고 재시작한다. 별도 .tmp-creative-local/owner.txt가 있으면 그 값이 우선한다. 다른 PC의 파일을 복사하지 않는다.
4. [로컬 /creative](http://localhost:3000/creative)에서 로그인 상태와 잔여 횟수 0을 확인한다. 로컬 조회 서버는 일반 `npm.cmd run dev`와 설정이 다르다. 작업 종료 시 Ctrl+C로 중지한다.

|localStudio.mjs가 자식 프로세스에 적용하는 변수|동작|
|---|---|
|CLICK_CREATIVE_STORAGE, CLICK_CREATIVE_MODE, CLICK_CREATIVE_ENGINE|각각 local, development, 15c. 로컬과 기존 운영 저장 경로를 분리한다.|
|DATABASE_URL, DATABASE_URL_UNPOOLED|빈 값으로 고정한다. 로그인 시 회원 갱신과 Creative 장부가 운영 DB를 사용하지 않는다.|
|AUTH_URL, AI_ALLOWED_ORIGINS|localhost의 3000번 원점으로 제한한다.|
|CLICK_CREATIVE_DAILY_GENERATE, CLICK_CREATIVE_DAILY_SPLIT, CLICK_CREATIVE_DAILY_TEXT, CLICK_CREATIVE_DAILY_USD|기본 모두 0이다. 이전 실험에서만 --one으로 1, 0, 0, 0.25를 사용했다.|
|CLICK_CREATIVE_LOCAL_ONCE, CLICK_CREATIVE_LOCAL_AUDIT|--one에서만 yes. 기존 장부에 작업 한 건이라도 있으면 재예약을 막고 기획·검증 진단을 저장한다. 승인 없이 --one을 실행하거나 장부를 초기화하지 않는다.|

로컬 장부는 `.tmp-creative-local/jobs.sqlite`, 프로젝트는 `.tmp-creative-local/<UUID>/`에 있다. SQLite 트랜잭션에서 중복 키·진행 작업·시간대·횟수·예산을 검사한다. 이미지 완료 시 poster.png와 preview.webp, 편집 시 관련 파일을 같은 프로젝트에 둔다. 쿠키 인증과 서버 소유권 확인을 거쳐 파일을 연다. 로컬 자료는 PC 파일 권한의 보호를 받는다. 폴더 전체를 공유하지 않는다.

## 3. 저장 기획을 무료로 재검토하기

ZIP의 실제 기록에서 plan이 Helium 응답, review가 당시 검증이다. offline-review17.json의 review는 개선 후 검증, unsentPrompt는 미전송 prompt 문자열이다. 완전한 fal HTTP 요청이나 신규 결과 이미지가 아니다. 다음 명령은 압축을 푼 폴더에서 실행하며 네트워크를 사용하지 않는다.

~~~powershell
$actual = Get-Content -Raw -Encoding UTF8 .tmp-creative-local/actual17.json | ConvertFrom-Json
$offline = Get-Content -Raw -Encoding UTF8 .tmp-creative-local/offline-review17.json | ConvertFrom-Json
$actual.plan.candidates.Count
$actual.review.issues
$offline.review.issues.Count
$offline.sent
$offline.unsentPrompt
~~~

자동 검증을 재현할 때는 [로컬 테스트](phase16Local.test.mjs)의 fakeFal에 저장된 plan을 raw로 주고 원래 memo를 사용한다. 임시 장부와 가짜 이미지 수신기를 유지한다. 텍스트만 확인할 때는 direction15Core.mjs의 reviewPlan과 liveCampaign.mjs가 만드는 동일한 문구·사실·요청 조건을 사용한다. 현재 웹 생성 버튼은 새 기획을 요청한다. 저장 기획만으로 NB3를 호출하는 전용 웹 기능은 없다. 재사용을 위해 기획부터 다시 제출하지 않는다.

## 4. 지민이의 Vercel Preview 설정

이번 인수인계에서는 Vercel 설정과 배포를 실행하지 않았다. 프로젝트 권한이 있는 지민이가 다음 순서로 진행한다.

1. 운영과 다른 시험용 Neon DB를 준비한다. 회원과 원본 데이터가 없는 환경인지 확인하고 lib/db/schema.sql의 users와 ai_usage 등 스키마를 적용한다. `npm.cmd run db:setup`은 .env.local의 DATABASE_URL에 쓰므로 시험 DB만 지정된 별도 복사본에서 실행한다. 로그인하면 users가 갱신된다.
2. PostgreSQL 회귀 14건은 로그인하기 전 빈 시험 DB로 검증한다. [phase12Db.test.mjs](phase12Db.test.mjs)는 운영과 같은 호스트 또는 실제 회원이 있는 DB를 거부한다. 기본 복사본의 운영 비교 설정은 유지하고 별도 Git 제외 시험 파일에 DATABASE_URL 한 줄만 둔다. 시험 DB 파일과 .env.local의 대상이 달라야 한다.

~~~powershell
$env:CLICK_PHASE12_DB_TEST_FILE = ".env.phase12-test.local"
node --import ./lib/ai/creative/loader.mjs --test lib/ai/creative/phase12Db.test.mjs
Remove-Item Env:CLICK_PHASE12_DB_TEST_FILE
~~~

3. Vercel 프로젝트의 Storage에서 기존 공개 Blob과 다른 Private Blob을 생성한다. Preview 전용 읽기·쓰기 토큰을 CLICK_CREATIVE_BLOB_READ_WRITE_TOKEN에만 연결한다. 공개 BLOB_READ_WRITE_TOKEN을 덮어쓰지 않는다. 토큰 문자열뿐 아니라 저장소도 달라야 한다.
4. Project → Settings → Environment Variables에서 Preview 범위와 해당 브랜치를 선택한다. 아래 표를 적용한다. Production 범위의 변수는 바꾸지 않는다.
5. 고정 Preview 도메인을 카카오 앱 웹 도메인에 추가하고 같은 원점의 /api/auth/callback/kakao 를 Redirect URI로 등록한다. 로컬과 같은 카카오 앱인지 확인한다. 별도 배포 승인이 난 뒤 새 Preview 빌드에 변수를 반영한다. 기존 배포에는 소급 적용되지 않는다.

|Preview 변수|설정|
|---|---|
|AUTH_SECRET, AUTH_KAKAO_ID, AUTH_KAKAO_SECRET|서버 전용 로그인 설정. 필요 시 AUTH_URL을 고정 HTTPS 원점으로 설정|
|DATABASE_URL|시험 DB 연결. DATABASE_URL_UNPOOLED는 Creative가 직접 요구하지 않으며 다른 기능에서 사용하면 같은 시험 DB로 설정|
|FAL_KEY, CLICK_CREATIVE_BLOB_READ_WRITE_TOKEN|승인된 fal 계정과 전용 Private Blob 설정|
|CLICK_CREATIVE_MODE|preview. VERCEL_ENV는 플랫폼의 preview 값과 일치해야 한다.|
|CLICK_CREATIVE_ALLOWED_USERS|허용된 카카오 숫자 회원번호를 쉼표로 구분. 비면 전원 차단|
|CLICK_CREATIVE_DAILY_GENERATE, CLICK_CREATIVE_DAILY_SPLIT, CLICK_CREATIVE_DAILY_TEXT, CLICK_CREATIVE_DAILY_USD|초기 모두 0. 유료 승인 범위 안에서만 변경|
|CLICK_CREATIVE_ENGINE|기본 15c. 기존 기획과 입력으로 복귀할 때만 legacy|
|AI_ALLOWED_ORIGINS|필요 시 승인된 정확한 HTTPS 원점만 지정. 기존 AI 기능에도 영향이 있다.|
|CLICK_CREATIVE_STORAGE, CLICK_CREATIVE_LOCAL_ONCE, CLICK_CREATIVE_LOCAL_AUDIT|Preview와 Production에서 설정하지 않는다. local을 지정하면 배포 환경의 실제 서비스가 차단된다.|

## 5. 검증과 다음 순서

- 먼저 허용 계정으로 /creative와 /api/creative/status를 확인한다. 허용하지 않은 계정은 403, 비로그인은 401이어야 한다. 서비스가 꺼져 있으면 404다.
- 시험용 소유자 A의 포스터가 이미 있다면 로그인 브라우저를 분리해 원본·미리보기·편집본 파일 URL과 프로젝트 조회를 시험한다. A는 정상 조회, 다른 허용 계정 B는 404, 비허용 계정은 403, 비로그인은 401이어야 한다. 응답에 원본이나 Blob 주소가 없어야 한다. 실제 포스터가 없다면 이 검사를 미완료로 남긴다. 시험 목적으로도 무승인 생성을 하지 않는다.
- 일일 횟수는 사용자별, USD 예산은 전체 계정 합산이며 한국 날짜 기준이다. 생성 $0.25, 분리 $0.50, 글자 재생성 $0.10을 예약한다. 실청구 상한은 아니다. 응답 유실 시 작업 상태와 장부부터 확인한다. 금액 미확인은 null로 두고 예산에서 예약액을 유지한다. 중복 키로 새 호출을 만들지 않는다.
- 다음 개발은 ① 시험 DB 및 Preview 권한 확인 ② 미전송 문안의 제품 사실과 문구 검토 ③ 별도 승인 후 저장 기획 재사용 경로 결정 ④ 실제 이미지 한 장의 한글·가격·구도 및 다운로드 확인 ⑤ 계정 간 차단과 편집 검증 순서다. 운영 전 [PHASE13.md](PHASE13.md)의 보관·삭제와 CRON_SECRET 요건을 확인한다.
