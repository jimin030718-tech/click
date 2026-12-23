# CLICK V2 팀 인수인계

기준은 원격 main 856d225와 feature/click-v2-phase9-handoff의 Phase 9 작업이다. [PHASE9.md](PHASE9.md)에 이전 라이브 시연과 캔버스 검증의 상세 기록이 있다. 해당 문서의 브랜치와 서버 상태는 당시 기준이다. 이번 반영에서는 기능을 추가하지 않았다.

## 새 작업 폴더에서 검토하기

Node 24와 PowerShell 기준이다. 기존 작업 폴더의 파일을 덮어쓰지 않도록 새 clone에서 진행한다.

~~~powershell
git clone --branch feature/click-v2-phase9-handoff https://github.com/jimin030718-tech/click.git click-phase9
Set-Location click-phase9
npm.cmd ci
npm.cmd ci --prefix lib/ai/creative/press --ignore-scripts
node lib/ai/creative/press/setup.mjs
~~~

마지막 두 명령은 press 실험 테스트용 의존성과 글꼴 설치다. 설치에는 네트워크가 필요하다. 테스트 명령은 PHASE9.md 하단을 참고한다. studio의 정적 페이지 검사 전에 npm.cmd run build를 실행한다.

`CLICK_V2_Local_Evidence.zip`은 별도 전달하는 증빙용 자료다. 실제 생성 포스터 3종, 재검증된 레이어 4개, Phase 8~9 화면 캡처와 보고서가 들어 있다. 실행용 `.tmp-phase9` 폴더, 공급자 원본 응답, 원문 로그 및 원본 사용량 JSON은 포함하지 않는다. 압축을 풀어 이미지와 보고서를 확인할 수 있지만 저장된 작업을 복원하거나 재생하는 용도는 아니다. 누락 자료는 ZIP의 `MISSING.txt`에 적었다.

~~~powershell
$env:CLICK_PHASE9="review"
npm.cmd run dev -- --hostname 127.0.0.1 --port 3199
~~~

http://127.0.0.1:3199/creative 에서 화면과 입력 흐름만 확인한다. 증빙 ZIP에는 저장된 작업 데이터가 없어 실제 Phase 9 결과를 화면에서 복원할 수 없다. 아래 세 문장은 과거 검증 입력 기록이며 새 clone에서 재제출하지 않는다. review 모드에서는 저장 데이터가 없으면 요청이 실패하고 외부 호출로 대체하지 않는다. 결과 화면과 편집 상태는 ZIP의 screenshots에서 확인한다.

- 생딸기라떼 6500원 홍보 포스터 만들어 줘.
- 떡볶이 5500원 포스터 만들어 줘.
- 크루아상 4200원 포스터 만들어 줘.

객체의 로컬 이동·크기 변경 및 PNG 화면 캡처는 과거 시연 기록이다. 전후 비교는 원본과 로컬 편집 결과이며 가격 내용 자체의 AI 변경은 미실행이다. ZIP에는 실제 호출 권한과 누적 과금 잠금 기록이 포함되지 않는다. 검토 폴더를 유료 환경으로 전환하지 않는다.

## 구현과 검증 경계

- PosterPreview.tsx와 previewServer.mjs가 입력, 표시 문구, 사진·로고, 요청 동의, 동일 요청 차단, 캐시와 모드 검사를 맡는다. campaign.mjs와 studioDirection.mjs는 fal Helium 한 번으로 후보 세 개를 비교하고 Nano Banana 3에 완성형 포스터를 요청한다. transport.mjs가 서버에서 fal을 호출한다.
- facts.mjs와 livePlan.ts는 디자인 표현과 상품 주장을 구별하고 문제가 있는 문장을 제외한 뒤 재검증한다. live.mjs의 studio 진단은 별도 경로다. 과거 팀원 오류의 원본이 없어 정확한 표현은 미확정이다.
- posterParts.mjs는 배경 순서, 알파와 재합성을 검사한다. ObjectCanvas.tsx가 기존 EditorCanvas와 PosterMoveable을 사용한다. 마스크 편집은 기존 maskedEdit.mjs가 담당한다. 저장된 분리 자료는 원래 응답 순서로 읽어 등록하며 rechecked-registered 파일이 보정 후의 실제 역할을 나타낸다.
- AI 호출은 서버의 fal 경유 Helium 기획과 Nano Banana 3 이미지 생성·분리로 한정되며 Google 직접 유료 호출은 없다. 비용은 공급자 응답의 usage 값을 기록한다. 생성 3회와 분리 1회는 응답 기준 합계 USD 0.80938404였다. 가격은 fal 응답 값이며 계정 잔액·환불·다른 실험 비용을 나타내지 않는다. 실제 상품 사진은 전송하지 않았다.
- 승인 슬롯과 중복 방지는 현재 로컬 작업 폴더의 lock 파일로 관리한다. 분산·계정 단위의 원자적 사용량 관리가 아니며 서버 여러 대, 파일 삭제, 장기 보관을 견디는 과금 장부가 아니다. 저장된 요청·공급자 응답·이미지·사용량에는 민감한 내용이 포함될 수 있으므로 외부 공유하거나 Git에 추가하지 않는다.
- 2026-12-23 재검증: 전체 Node 자동화 테스트 457/457 통과(실패·취소·건너뜀 0), TypeScript `--noEmit` 통과, `npm.cmd run build` 통과(Next.js가 정적 페이지 51개 생성), `git diff --check` 통과. 이번 검증 중 유료 AI 요청은 0회다. 공용 UI 전체, 로그인, 운영 DB, 실상품 사진, 라이브 공급자 동작은 실사용 검증하지 않았다.
- Phase 8~9 브라우저 시연 결과는 당시 Chrome 로컬 캡처다. 외부 호스트를 막은 환경에서 원격 웹폰트 적용은 검증되지 않았다. 실제 AI 가격 객체 수정, OCR, 고스트 픽셀과 상업용 품질은 미검증이다.
- 배포 경계: `app/api/creative-preview/route.ts`는 `NODE_ENV !== "development"` 또는 `VERCEL`일 때 404를 반환한다. PR #24의 Vercel 자동 Preview는 Ready이며, 익명 GET으로 `/creative` 화면이 열리고 Preview API GET은 404임을 확인했다. 기존 `/api/ai/*`는 세션·사용량 확인을, `/api/upload`는 세션 확인을 요구한다(호출은 하지 않음). Preview의 접근 보호와 환경 변수 설정은 확인하지 못했으므로 배포 담당자가 외부 공개 여부와 비운영 키·DB 사용을 확인해야 한다. Preview만 자동 생성됐고 운영 배포나 merge는 하지 않았다.

## 다음 작업 제안

1. **Phase 10 객체 수정 검증** — B는 분리된 가격 객체 한 건에 대한 별도 비용 승인을 받은 뒤 6,500원에서 8,500원 변경을 검증한다. 원본 좌표, 미선택 픽셀, 숫자 OCR, 잔상, 복원 경계와 취소·적용 전후를 기록한다. 실제 상품은 전송 동의를 받은 사진으로 별도 검증한다.
2. **Phase 11 편집과 저장** — A와 B는 전체 DesignFlowState에 대한 타입 단언을 줄일 이미지 슬롯 계약, 3:4 출력 정합성, 장면 직렬화와 재편집을 협의한다. C와는 소유자, 저장 만료, 삭제 및 복구 정책을 결정한다. 현재 scene.json과 영구 편집 이력은 없다.
3. **Phase 12 제한 시연** — C와 배포 담당자는 접근 인증, 타인 결과 차단, 서버 간 중복 요청 및 비용 제한, 비공개 저장소를 검증한다. B는 중복 객체와 부분 분리 실패 복구를 점검한다. 공유 타입과 라우트 변경은 담당자 협의 후 별도 PR로 진행한다. Vercel에서 현재 개발용 API는 차단된다. Preview와 운영 배포는 별도 승인 대상이다.

외식업 서비스 개편안에 기록된 개발 순서와 역할, 저장소의 INTEGRATION.md 및 V2.md에 적힌 진입점·A/B/C 협의 순서를 참고했다. 다만 별도의 Gemini 연구 결과와 ChatGPT 수정 지침 원문은 확인하지 못했으므로 모델 비교 결과를 새로 주장하지 않았다. 위 Phase 10~12는 현재 코드·Phase 9 증빙과 확인 가능한 개발 로드맵을 맞춘 제안이다. 로컬 참고 자료는 개인 링크와 미검토 자산이 포함될 수 있어 PR 및 증빙 ZIP에 포함하지 않았다.
