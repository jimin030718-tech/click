# CLICK 외식업 초안 실험실

## 실행과 검증

Node 24.22, 저장소 루트의 PowerShell에서 실행한다. 새 패키지가 필요 없다.

```powershell
node lib/ai/creative/server.mjs
# http://127.0.0.1:4317/ 접속. 종료는 Ctrl+C
```

preview.html은 서비스 라우트에 노출되지 않는다. 단독 파일을 열면 POST가 동작하지 않는다. 합성 자료만 사용한다. 사진은 로컬 브라우저의 blob으로 남으며 사진 역할을 직접 지정한다. 개발 분석에서 원본 사실과 수정 후 blocks를 비교한다. 새로고침하면 이력을 잃는다.

```powershell
node --import ./lib/ai/creative/loader.mjs --test lib/ai/*.test.ts templates/final/*.test.ts
node --import ./lib/ai/creative/loader.mjs --test lib/ai/creative/*.test.mjs
node lib/ai/creative/cases.mjs "../click/reference/Click_외식업_AI_검수사례_20건.json"
node_modules/.bin/tsc.cmd --noEmit
npm.cmd run build
git diff --check
```

loader.mjs는 로컬 Node에서 확장자 없는 TS import와 @/를 해석한다. 기존 218건과 신규 56건 통과. plan.test는 금액·조건·정정·시간대·제외, design.test는 배치와 오류 검출, engine.test는 수정·경계·Mock 검증을 담당한다. 검수 20건은 사례별 JSONL로 출력한다. 질문 유무 불일치와 금지 문자열 완전 일치 각각 0건. 예상값은 실행 후에만 참조한다. 문구의 의미, 누락, 사진 매칭, 수정 전후 보존은 사람이 expected와 대조해야 한다. OCR과 모델의 합격률은 측정하지 않았다.

## 변경 경계와 진행 기록

1. 기존 useDesignFlow가 2~5단계와 사진, 편집 스냅샷을 관리한다. templates/final/catalog의 경민 9종과 한솔 7종은 parsePosterTemplate을 통해 이미지와 텍스트 슬롯으로 변환된다. layoutGeometry의 fitImage, intersect, estimateSafeZone은 기존 마스크와 보호 영역에 맞춘다. 기존 buildImagePrompt, moodPrompts, designMoodPalettes와 imageAnalysisMood는 이미지 연출용이다. config에는 생성 google/nano-banana-3, 보정 edit, 분리 fal-ai/birefnet이 있다. generateRoute는 요청 출처와 본문, 사용자 한도, 결과 다운로드와 Blob 저장 및 사용량 기록을 담당한다. 기존 PosterArtwork와 ExportStep 결과에는 변경이 없다.
2. 별도 엔진은 고정 슬롯 선택 전에 의도를 추출한다. server.mjs의 루프백 POST /plan → engine.ts create(입력, 기준시각) → plan.ts plan → 수정 명령 재생 → profiles.ts 후보 선별 → design.ts design 및 review → preview.html 렌더링과 글자 실측 순이다. 원본 facts와 계산값은 이력 근거이고 현재 출력은 blocks와 design.pages이다. 사진 연결은 순서만 사용한다. 가격 충돌 등은 question 한 개로 표시한다. 수정할 값이 모호하면 거절한다.
3. 재고 사정 노출, 구분자가 있는 문서의 누락, 중복 제목과 수정 시 기준 날짜 이동을 보완했다. 로컬 formatter가 한 줄 타입 멤버 구분자를 제거해 직접 수정했다. 다시 포맷하면 tsc를 확인한다.

입력 예시

```json
{"memo":"내일 휴무","asOf":"2026-12-21T09:00:00+09:00","docs":[],"photos":[],"edits":[]}
```

응답 발췌

```json
{"mode":"rules","goals":["휴무 안내"],"blocks":[{"id":"heading","role":"title","text":"휴무 안내"},{"id":"memo-0","role":"detail","text":"2026-12-22 휴무"}],"question":null,"publishable":false}
```

TXT와 CSV는 UTF-8 단순 메뉴 행 위주다. 예를 들어 우동,4500을 처리한다. 인용부호 안의 줄바꿈과 복잡한 표는 미지원이다. PDF·엑셀은 입력 단계에서 거절하며 provider.ts Parser 구현과 별도 안전한 파일 검사가 필요하다.

## 다음 연결 순서

1. C는 Gate의 세션 인증, 자산 소유권·허용 호스트 확인, 사용자별 요청 ID와 본문 결합, 원자적 중복 방지와 비용 예약·환불, 보관 기간을 결정한다. 실제 서비스에서는 기존 aiRequest 크기·출처 검사를 유지한다. 로컬 서버는 인증이 없고 외부 호출·DB·파일 저장·본문 로그가 없다. 정규식만으로 개인정보나 문서 지시문을 완전히 걸러낼 수 없다.
2. B는 동의와 민감정보 제거 후 AssetReader로 소유 자료를 읽고 Provider.infer를 서버 SDK에 연결한다. 키는 .env.local에서만 읽는다. provider.ts의 system이 전체 시스템 지침이며 사용자 데이터는 별도 JSON 메시지로 전달한다. schema로 출력을 제한하고 analyze가 출처 인용과 신뢰도를 검증한다. Mock은 빈 구조만 돌려준다. analyze는 현재 create와 분리되어 있다. 모델 value를 직접 게시하지 말고 근거 대조, 가격 재계산, 조건·제외·정정 검증 후 블록 변환기를 구현한다. 의미 평가에는 input과 asOf만 전달하고 사진 설명과 실제 OCR은 분리한다.
3. 디자인팀은 profiles에 make 호출을 추가하고 고유 ID, 목적, 비율, 여백, 서체 사용권, 출처와 승인 버전을 기록한다. 12종 모두 개발용이다. hero의 legacy는 km-a-centered를 가리킨다. 실제 디자인 자산과 프롬프트는 승인 후 연결한다. 현재 사진은 contain으로 보존하고 배경색을 연장한다. 실제 이미지 확장이나 시각 AI 평가는 없다.
4. A는 600×840 기준 좌표를 비율로 변환하고 여러 페이지, 사진별 상품 ID, 그룹과 수정 버전을 편집·내보내기에서 동일하게 유지한다. 출력 용지와 여백, 인쇄 글자 크기 및 실물 검수 기준을 디자인팀과 정한다. 현재 단순 세로 흐름과 일부 사진 분할만 제공한다.
5. 남은 우선순위는 복합 할인과 조건 검수, 문장형 메모의 고객용 문구 재작성, 선택적 날짜 수정과 대표 상품 교체, 실제 사진 대조, 승인된 자료로 시각 품질 평가 순이다. 승인 전 자동 게시하지 않는다.
