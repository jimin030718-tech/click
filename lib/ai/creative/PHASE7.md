# Phase 7 · 로컬 제작 화면 검증

## 무료 실행

Node 24에서 저장소 루트의 npm.cmd run dev로 시작하고 http://localhost:3000/creative 를 연다. 광고 포스터 탭에서 Phase 7 파스타를 고르고 메모 입력 후 사례 불러오기를 누른다. 표시된 영역을 확인하고 선택한 부분만 수정을 누른다. 수정 전 비교, 결과 보기, 직접 검수 체크, 적용, 원본 해상도 PNG 저장, 되돌리기를 확인한다. 드래그로 영역을 바꾸면 저장본의 영역과 달라 재생되지 않는다. 예시 영역 복원으로 돌아온다.

무료 재생은 이 PC의 .tmp-press/phase6-* 및 .tmp-phase7-proof/ 자료를 사용한다. Phase 5 원본 세 장과 그 수정본, Phase 6 수동 기획 다섯 장, Phase 7 실제 실험을 구분한다. 사용자가 입력한 사진과 메모를 새로 렌더링하지 않는다. 일반 텍스트와 독립 레이어는 기존 레이어 편집 탭으로 진입한다. 두 탭의 프로젝트를 서로 변환하지 않는다.

## 개발 Live와 한도

기본값은 비활성이다. 운영·Vercel에서는 라우트를 404로 닫고 개발 모듈을 가져오지 않는다. 로컬 개발 서버를 외부에 노출하거나 터널로 공유하지 않는다. 새 실험은 비용과 대상에 대해 별도 동의를 받은 뒤에만 실행한다. 아래 명령은 이미 완료된 파스타 검증을 반복하기 위한 것이 아니다.

```powershell
$env:CLICK_PHASE7="live"
$env:CLICK_AI_MODE="live"
$env:CLICK_P7_POSTERS="1"
$env:CLICK_P7_EDITS="1"
npm.cmd run dev -- --hostname 127.0.0.1 --port 4389
```

서버는 기존 FAL_KEY만 사용하고 fal OpenRouter google/gemini-helium과 google/nano-banana-3 또는 google/nano-banana-3/edit로 고정한다. 승인량은 작업 폴더별 .tmp-phase7 잠금 파일로 예약한다. 각 포스터 슬롯은 기획 최대 1회와 생성 최대 1회이고 편집은 별도 슬롯이다. 상한은 각각 2, 3이다. 자동 재시도나 레이어 분리는 없다. 중복 검사는 정확히 같은 입력에만 적용된다. 파일은 과금 증빙이므로 실패해도 임의로 지우지 않는다. 사용자별 장부가 아니며 서로 다른 작업 폴더와 기기에서 공유되지 않는다.

홍보 메모는 디자인 요청, ‘정확한 문구’는 제품명·가격·조건·매장 정보의 출처다. 제공되지 않은 성분을 추론하지 않는다. 확정 문구는 Helium에 재작성시키지 않는다. 상품은 첫 입력, 로고는 별도 참조로 제공하되 사진 없이 로고만 있으면 그 사실을 명시한다. [fal 편집 명세](https://fal.ai/docs/model-api-reference) 및 [Nano Banana 3](https://fal.ai/models/google/nano-banana-3/edit/api)의 image_urls와 mask_url을 사용한다. 3:4 원본을 보존한다. 기존 5:7 레이어 편집으로 이동하려면 재단 안전성 별도 검토가 필요하다.

기획과 생성은 분리되어 있다. .tmp-phase7 내부에 모델 답변, 검증 사유, 필터링 주체, 검증된 디자인 및 실제 프롬프트, 사용량을 기록한다. 검증 오류 시 원문이 남아 있고 이미지 호출이 0회인 동일 요청만 명시적으로 이어서 재검증한다. 재검증은 한 번만 허용한다. 이미 저장된 포스터는 새 호출 없이 복원한다. 상품 사실 검사에는 사전 기반 한계가 있다. 임의의 모든 금지 문구나 시각적 재료 변화를 판별하지 못한다. 저장 폴더는 개인정보가 포함될 수 있어 공유·커밋·배포하지 않는다.

## 실제 실험과 검증 한계

파스타 원본 파일은 reference/테스트용 상품 사진.jpg다. 실제 메뉴·판매가는 확정 정보가 아니며 실험 가격을 사용했다. 원본 기획에서 organic brush-like edges와 warm cream (#F5EFE0) surfaces를 상품 사실로 오인했다. 디자인 문맥을 보정한 뒤 원본 응답을 그대로 재검증했다. 수동 기획 대체는 없다. Next.js의 fetch 참조가 바뀌어 생성 결과 다운로드가 차단됐고, [fal 요청 기록](https://fal.ai/docs/platform-apis/v1/models/requests/by-endpoint)의 해당 시간대·엔드포인트·비용이 일치하는 단일 응답에서 복구했다. 이후 전송기 선택 여부는 요청 시작 전에 고정했다. 정상적인 단일 연속 실행은 다음에 별도 검증해야 한다.

결과는 .tmp-phase7-proof/의 original.jpg, before.png, after.png, comparison.jpg, before-price.png, after-price.png에 있다. 헬륨, 생성, 수정 비용은 각각 USD 0.002943, 0.121789869, 0.092228778이다. 전체 USD 0.216961647. 환불 및 잔액은 확인하지 않았다.

```powershell
node lib/ai/creative/auditPhase7.mjs
node --import ./lib/ai/creative/loader.mjs --test lib/ai/*.test.ts templates/final/*.test.ts lib/ai/creative/*.test.mjs lib/ai/creative/press/*.test.mjs
```

auditPhase7은 보관된 원본과 최종 결과를 독립 디코딩해 비교한다. 레퍼런스 ID와 기존 시각 검수 기록도 대조한다. 한국어 인식이 설치된 Windows에서는 ocrProof.ps1에 가격 크롭 경로를 전달해 로컬 OCR을 확인한다. PowerShell 정책이 스크립트 실행을 막는 경우 보안 정책을 변경하지 않는다. 이번에는 동일한 Windows OCR 함수를 셸에서 직접 실행했다. 가격은 양쪽 모두 인식했고 장식 제목은 육안만 확인했다. 웹 화면은 OCR 검증을 자동 수행하지 않는다. 검토 전 후보와 적용된 이력을 분리한다. 메모리 미리보기는 30분 또는 최근 12개로 제한된다.

## 팀 인계와 Preview

- A 담당은 완성형 PNG 원본과 별도 마스크, 변경 사각형, 기대 문구, 검수 상태, 이전 버전 ID를 합의한다. 이번 변경은 픽셀 단위다. 분리되지 않은 타이틀을 일반 텍스트로 가장하지 않는다. 실제 편집기로 전달할 때 원본 해상도와 상대 좌표, 3:4와 5:7 변환에 주의한다.
- C 담당은 사용자 세션, 비공개 자산 저장소, 소유권 검사, 내구성 있는 버전 이력, 요청별 예약·청구·환불·중복 방지, 삭제 기한이 필요하다. URL의 무작위 ID와 개발용 Host 검사만으로 사용자를 인증할 수 없다.
- Vercel Preview에서는 CLICK_PHASE7 및 CLICK_AI_MODE를 live로 설정하지 않고 CLICK_P7_POSTERS와 CLICK_P7_EDITS는 0으로 둔다. Phase 7용 키는 필요 없다. 기존 서비스의 인증과 DB는 팀의 별도 Preview 설정만 사용한다. 배포 가능한 공개 체험에는 재배포 허가를 받은 자산, 요청 크기와 실행 시간에 맞는 업로드·작업 큐, 비공개 결과 URL, 서버 전용 FAL_KEY, 과금 및 접근 통제 검증이 선행되어야 한다.
- 현재 상태는 로컬 통합 실험용이다. 사용자 승인 전 커밋, 푸시, PR, 배포를 진행하지 않는다.
