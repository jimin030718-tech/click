# CLICK 자유 입력 흐름 통합 계획

## 검토 기준과 실행

2026-12-22 fetch 기준 origin/main과 feature/ai-creative-engine은 모두 1ef6ff5다. 기존 5단계 서비스는 유지한다. 승인 전 실험 범위는 lib/ai/creative 안의 로컬 서버로 한정한다.

```powershell
# click-creative 루트, Node 24
npm.cmd run build
$env:CLICK_PREVIEW_PORT = "4329"
node lib/ai/creative/server.mjs
```

[입력과 결과](http://127.0.0.1:4329/studio) · [기존 홈 정적 비교](http://127.0.0.1:4329/before) · [분석 실험실](http://127.0.0.1:4329/)

기본 포트 4317과 충돌하지 않도록 예시에서는 4329를 쓴다. 기존 템플릿과 찜, 이용 안내 링크는 localhost:3000의 별도 CLICK 서버에 연결한다. 운영 주소로 보내지 않는다. 빌드 결과를 읽으므로 빌드 후 로컬 서버를 재시작한다. 별도 프로세스에서 next dev를 켜면 빌드 산출물 변경에 주의한다.

| 화면 | PC 1440×960 | 모바일 390×844 |
| --- | --- | --- |
| 기존 홈 | [PC](comparison/before1440.png) | [모바일](comparison/before390.png) |
| 신규 입력 | [PC](comparison/studio1440.png) | [모바일](comparison/studio390.png) |
| 신규 결과 | [PC](comparison/result1440.png) | [모바일](comparison/result390.png) |

[실제 내려받은 PNG](comparison/CLICK-1.png). 비교 대상은 프로덕션 빌드가 생성한 홈의 정적 마크업이다. Chrome에서 외부 호스트를 차단해 웹폰트 대체 글꼴이 보일 수 있다. 로그인 이후의 동적 메뉴와 개인화 정보는 캡처에 포함되지 않는다.

## 현재 화면 분석

- app/layout.tsx와 components/layout/AppShell.tsx가 브랜드, 메뉴, 푸터와 모바일 메뉴를 공유한다. 헤더는 최대 1240px, 좌우 32px, 높이 88px이며 640px 이하에서는 좌우 16px, 높이 72px이다. 로고는 /assets/click-logo.png 46px와 CLICK 37px 800 조합이다. 햄버거는 span 세 개, 새 디자인 아이콘은 원 안의 ＋이다.
- app/globals.css의 Pretendard, Pretendard Variable, 시스템 순서를 따른다. 기본 배경 #f2f2f2, 본문 #323232, 종이 #fffdf8, 강조 #424b54다. 헤더 하단은 1px 반투명 경계선, 주 버튼은 999px 반경과 0 6px 18px 그림자를 사용한다.
- app/page.tsx의 hero는 최대 1000px, 제목은 20~58px 800, 자간 -0.055em이다. category-tabs 아래에 최종 16종과 추천 카드가 온다. 신규 진입 화면에서 탭과 카드가 있던 자리에 하나의 입력 폼을 배치한다. question-panel의 24px 반경, 1px 경계, 0 18px 50px 그림자, textarea의 15px 반경과 포커스 처리를 재사용한다.
- studio.mjs는 홈 빌드의 헤더·푸터·CSS 링크를 추출한다. studio.html은 기존 클래스와 화면 전용 배치만 사용하고 studio.js가 입력과 PNG를 처리한다. 기존 preview.html은 기능 검사용이다. 빌드 HTML 추출 방식은 실험 전용이며 제품에서는 AppShell을 직접 사용한다.

## 통합 순서와 담당별 변경 예고

아래 경로는 협업 전 검토 대상이며 이번 변경에 포함하지 않았다.

1. **공용 담당과 C**가 별도 /creative 경로와 기본 비활성 기능 플래그를 먼저 합의한다. AppShell 안에서 입력 폼만 Client Component로 구현한다. app/page.tsx, components/layout/AppShell.tsx의 기존 템플릿 링크와 /saved, /mypage, 로그인·로그아웃, 돌아가기 동작은 유지한다. 검증 후에만 홈 기본 진입점을 변경한다. 비활성 시 기존 홈이 즉시 표시되어야 한다.
2. **B와 C**가 기존 업로드의 소유권 검증을 통과한 자산 ID, 메모, 문서 ID, 기준 시각, 요청 ID를 서버에서 결합한다. app/api/ai의 인증·출처·용량·사용량 검사를 거쳐 create를 호출한다. 현재 브라우저의 blob URL은 저장하지 않는다. 취소와 재시도 시 중복 과금 방지 및 삭제 기한을 먼저 합의한다. 실제 모델은 사용자 동의, 비식별화, 공급자와 비용 한도 확정 후 별도 활성화한다.
3. **B**가 필수 충돌 한 건만 입력창 아래 표시한다. 현재는 원문을 직접 정정해 재제출한다. 통합 시 질문 ID와 정정 출처를 보존한다. 결과에는 design.pages, blocks, facts, version, history, 원본 자산 ID를 함께 전달한다. 수정 중에도 직전 성공 버전을 유지한다. 대표 가격과 기간, 적용 대상이 불명확하면 다운로드 전에 해결한다.
4. **A와 C**가 components/create/useDesignFlow.ts와 DesignFlow의 초기 스냅샷 주입 방식을 합의한다. draftId로 소유권 확인 후 4단계로 진입한다. 메모나 사진 URL을 쿼리에 넣지 않는다. 기존 순서와 renderEditorStep(flow) 호출은 유지한다. 현재는 /create/km-a-centered로 새로 시작하는 링크만 제공한다.
5. **A**가 components/editor/EditorCanvas와 PosterArtwork에 페이지별 레이어를 매핑한다. x·w는 600, y·h는 840으로 나누고 크기, 자산 ID, z 순서, contain, 잠금, 블록 ID를 유지한다. 기존 exportPoster.ts의 renderPosterCanvas, savePosterPng, savePosterPdf를 공통 결과 DOM에 연결한다. 현재 5:7과 기존 1240×1754 비율 차이는 여백 또는 용지 선택으로 해소한다. 임의로 늘리거나 자르지 않는다.
6. **C와 공용 담당**이 저장 스키마에 버전과 페이지·레이어 정보를 추가할지 결정한다. 기존 찜 ID와 생성 초안 ID는 분리한다. 이전 저장본 열기, 다른 사용자 접근 차단, 재로그인, 다중 페이지 저장·복원, 수정 전후 PNG/PDF 비교가 통과한 후 내부 사용자부터 공개한다. 이상 시 플래그를 끄고 이전 경로로 복귀한다.

## 인수인계 및 Draft PR 검토 기준

**feat: 자유 입력 기반 AI 포스터 제작 및 Gemini·Nano Banana 3 연동 파이프라인 구현**

기존 서비스의 5단계 흐름은 유지한다. `lib/ai/creative/`의 V2 실험은 자유 입력·자료 첨부, 사실과 광고 카피 분리, 동적 레이어, Gemini Helium과 fal Nano Banana 3 생성·편집 어댑터, 수정·되돌리기, PNG 저장, 시각 검수 및 전체 이미지 시안 비교를 다룬다.

### 개발 재개

- Node 24 환경의 개발 브랜치 루트에서 빌드 후 `$env:CLICK_PREVIEW_PORT = "4344"`와 `node lib/ai/creative/mockStudio.mjs`를 실행한다. [모의 제작 화면](http://127.0.0.1:4344/studio)에서 TEST 01과 “가격만 8500원으로 변경”을 확인한다.
- fal과 Vercel 계정은 팀원이 관리한다. Gemini 및 fal 키를 확보한 뒤 [V2 설정과 실모델 실행 절차](V2.md)에 따라 로컬 .env.local에만 설정한다. 별도 과금 승인을 받은 다음에만 기획 1회와 1K 이미지 1회를 허용하고 `node lib/ai/creative/server.mjs`를 실행한다. 예상 합계 US$0.06~0.09이며 상한은 아니다.
- 계정 권한과 실제 인증, 실물 사진 정체성, 상업 디자인 품질, A/B 비교를 먼저 검증한다. A는 편집기와 내보내기, C는 세션·DB·저장과 영구 사용량 관리, B는 모델 품질, 디자인팀은 사용 권한과 출력 검수를 담당한다.

### 제출 전 확인 결과

자동화 320건 통과(실패·건너뜀 0건), TypeScript와 webpack 빌드 통과, 정적 페이지 49개 생성. Chrome 1440px 및 390px에서 모의 입력으로 가격 변경과 복원, PNG 다운로드, 시각 검수·비교 UI까지 재확인했다. 실제 AI 호출은 0회이며 실모델 결과와 상업적 품질은 미검증이다. 사용자 승인과 PR 검토 전 main에 병합하지 않는다.

기존 서비스 코드는 `backup/click-20261222-1ef6ff5`에서 보존한다. [복구 절차](RECOVERY.md)에서 SHA와 복구 검증 범위를 확인한다.
