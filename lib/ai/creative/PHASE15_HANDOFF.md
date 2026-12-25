# CLICK Phase 15 인수인계

## 현재 상태

Phase 14의 3d66cf2에서 분기한 feature/phase15-art-direction이다. PR #31과의 의존 관계를 유지한다. 15C-2에서 기존 응답 두 건의 무과금 검증을 마쳤다. 새 포스터와 상품 간 품질 비교는 남아 있다. 실제 요청과 운영 전환은 승인 범위에 포함되지 않는다.

## 파일 열기

1. 로컬 .tmp-phase15/CLICK-Phase15-Handoff.zip을 별도의 빈 폴더에 모두 푼다. 숨김 폴더 두 개의 상대 위치를 유지한다. 기존 실험 폴더 위에 풀지 않는다.
2. 루트의 index.html에서 비교 갤러리를 연다. PHASE15.md에 실제 사용량, 중단 사유 및 설계 내역이 있다. MANIFEST.json은 SHA-256과 파일 크기 목록이며 자기 자신은 제외한다.
3. .tmp-phase15/latte/15B-2/index.html은 D3·15B-1·15B-2 비교판이다. 15B-2는 사용자가 작성한 수동 문안이다.
4. .tmp-phase15/15C/index.html은 15C-1 중단 당시 기록이다. 여기에 보이는 포스터는 이전 실험 결과다. 15C/recheck-tLwmQ3/의 prompt.json 두 개는 15C-2 미전송 후보이며 최초 원문은 15C/latte 및 15C/tteokbokki의 helium.json이다.

## 무료 재현

별도 작업 복사본에서 이 브랜치와 설치된 의존성을 준비한다. ZIP의 .tmp-phase14와 .tmp-phase15를 해당 복사본 루트에 둔다. 문서나 index.html을 저장소 루트에 덮어쓸 필요는 없다. 다음 명령은 PowerShell 기준이다. 재검증 도구는 인증 정보를 읽거나 실제 모델을 호출하지 않는다.

~~~powershell
node --import ./lib/ai/creative/loader.mjs lib/ai/creative/phase15CRecheck.mjs
node --import ./lib/ai/creative/loader.mjs lib/ai/creative/phase15Recheck.mjs
node --import ./lib/ai/creative/loader.mjs lib/ai/creative/phase15CReplay.mjs
node --import ./lib/ai/creative/loader.mjs --test lib/ai/creative/phase15.test.mjs lib/ai/creative/phase15C.test.mjs
~~~

첫 명령은 매번 15C/recheck- 하위에 새 경로를 만든다. report.json에서 두 건 모두 검증 통과와 호출 0회를 확인한다. 최초 검증과 개선 결과를 각각 initial-review.json과 review.json에서 대조한다. 15CReplay는 옛 응답의 고정 배치 차단을 관찰하는 별도 검사다. 15A용 phase15Replay.mjs는 고정된 재생 경로에 기록하므로 별도 복사본에서만 사용한다.

전체 검사 전 프로젝트와 press 하위 의존성 및 시험용 글꼴을 준비한다. lib/ai/creative/press/README.md를 참고한다. 빌드된 홈 화면을 읽는 테스트가 있어 먼저 빌드한다.

~~~powershell
npm.cmd run build
node_modules/.bin/tsc.cmd --noEmit
node --import ./lib/ai/creative/loader.mjs --test (git ls-files '*.test.ts' '*.test.mjs')
git diff --check
~~~

## 재개 순서

- 우선 두 미전송 문서의 의미 보존을 검토한다. 특히 자동 치환된 light tone 표현과 상품의 실제 온도·제공 상태를 확인한다. 영어 정규식은 사실과 비유를 완벽히 판정하지 못한다.
- 유료 실험은 비용과 대상에 대한 새 승인을 받은 뒤 진행한다. run15C는 기획부터 호출하므로 이미 저장한 두 문서를 재사용할 때 호출하지 않는다. 별도 이미지 전용 경로에서 검증 본문 일치, 기존 실행 기록, 상품별·전체 예산과 직전 정산을 확인한다.
- 미실행인 크루아상·물냉면·두부강정은 새 승인을 받은 동일 버전으로 각각 한 번씩만 기획한다. 중간에 엔진을 바꾸지 않는다. 다른 버전에서 기획한 두 상품과 결과를 구분한다. 모든 실패도 남긴다.
- 운영 경로, 외부 이미지, 레이어, 배포는 이 실험에 포함되지 않는다. 원본 이미지와 기록 ZIP은 로컬 전용이다.
