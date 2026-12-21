# CLICK 기존 서비스 백업 및 전환 절차

## 보존 기록

| 항목 | 값 |
| --- | --- |
| 생성 시각 (Git reflog, 한국 시간) | 2026-12-22T01:05:08+09:00 |
| 로컬·원격 백업 브랜치 | `backup/click-20261222-1ef6ff5` |
| 기준 | fetch 직후의 `origin/main`. 로컬 main은 38커밋 뒤에 있어 제외 |
| 커밋 | `1ef6ff5ee587b72e362f9bcc4c3768cc96c74573` |
| 커밋 시각 | 2026-12-21T00:45:08+09:00 |
| 트리 | `07b00ad827b099e487f6a5398cf09843c2dd51b7` |
| 신규 개발 | `feature/ai-creative-engine` 및 별도 작업 트리 `../click-creative` |

백업 브랜치에 커밋하거나 브랜치를 이동·삭제하지 않는다. 이후 main이 변경되면 전환 직전에 실제 운영 배포 SHA도 확인해 별도 보존한다. 이 기록은 Git으로 관리하는 서비스 소스와 그 이력을 대상으로 한다. origin의 동일한 이름의 브랜치에서 위 SHA를 확인했다. 새 복제본에서 로컬 백업 브랜치가 없으면 먼저 `git fetch origin` 후 `git branch --no-track backup/click-20261222-1ef6ff5 origin/backup/click-20261222-1ef6ff5`를 실행하고 아래 SHA 검사를 진행한다.

기존 feature/ai-beta의 스테이징·미커밋 파일과 reference 폴더, 백업 시점의 별도 개발 파일은 원래 위치에 유지한다. 환경 변수, 운영 DB, Blob 사진, 배포 설정은 Git 백업 범위 밖이다. 비밀 값은 문서와 PR에 남기지 않는다.

## 기존 소스 복원

이미 검증한 폴더는 `../click-restore-check-1ef6ff5`이다. 다시 복원하려면 저장소 루트에서 아래 명령을 실행한다. 대상 폴더가 존재하면 새 이름을 선택한다. 현재 작업을 덮어쓰거나 main을 되돌릴 필요가 없다.

```powershell
$sha = '1ef6ff5ee587b72e362f9bcc4c3768cc96c74573'
$branch = 'backup/click-20261222-1ef6ff5'
if ((git rev-parse --verify "refs/heads/$branch") -ne $sha) { throw '백업 참조 확인 필요' }
git worktree add --detach ../click-recovery $sha
if ($LASTEXITCODE) { throw '복구 폴더 생성 실패' }
Set-Location ../click-recovery
git diff --exit-code $sha --
if ($LASTEXITCODE) { throw '파일 차이 확인 필요' }
npm.cmd ci --offline --ignore-scripts --no-audit --no-fund
if ($LASTEXITCODE) { throw '잠금 파일 기준 의존성 캐시 확인 필요' }
node_modules/.bin/tsc.cmd --noEmit
if ($LASTEXITCODE) { throw '타입 검사 실패' }
npm.cmd run build
if ($LASTEXITCODE) { throw '빌드 실패' }
git status --short
```

캐시가 없는 환경은 승인된 패키지 저장소에서 같은 잠금 파일로 의존성을 준비한다. 별도 테스트 환경에서만 로그인, 마이페이지, 찜·저장본 재열기, 템플릿, 레이어 편집, PNG·PDF 다운로드를 확인한다. 이 복구 명령은 운영 배포나 DB 복원을 하지 않는다.

## 복원 검증 기록

2026-12-22, Node 24.22.3과 npm 11.19.1에서 167개 추적 파일 일치, 기존 테스트 218건 통과, TypeScript와 webpack 빌드 통과, 정적 페이지 49개 생성, 빌드 후 Git 변경 없음. 테스트 실행용 TS 로더만 신규 개발 폴더에서 읽었다. 복구 검증 폴더에서 다음 명령을 사용했다.

```powershell
node --import ../click-creative/lib/ai/creative/loader.mjs --test lib/ai/*.test.ts templates/final/*.test.ts
```

운영 배포, 실제 인증·저장·과금, DB 및 Blob 복구는 실행하지 않았다.

## 전환 승인 조건

1. **분리 개발** — 기존 AppShell, 공용 CSS, 편집과 내보내기 코드를 우선 재사용한다. 기존 경로와 기능을 유지하고 다른 담당 영역은 변경 전에 공유한다. 실험 경로와 기존 화면을 병행한다.
2. **데이터** — C 담당자가 DB 변경 전 스냅샷 ID, 시점, Blob 버전과 복구 담당자를 비공개 운영 기록에 남긴다. 격리된 사본에서 복원을 연습한다. 선택 필드나 새 테이블을 먼저 추가하고 구버전 읽기·쓰기와 신규 데이터 보존을 검증한다. 열 삭제, 덮어쓰기, 되돌릴 수 없는 변환은 전환과 분리한다.
3. **검증** — 실제 모델과 규칙 기반 결과를 구분하고 가격·조건·사진 매칭, PC와 390px, 저장·편집·출력, 인증과 다른 사용자 자산 접근 차단, 중복 비용 방지, 로그 개인정보 노출, 기존 테스트·신규 테스트·타입 검사·빌드를 확인한다. 미검증 항목이 있으면 전환을 보류한다.
4. **승인** — [통합 계획 및 PR 초안](INTEGRATION.md)을 기준으로 실제 구현한 기능을 제목에 쓰고 목적·세부 변경·파일 범위·검증 결과·미완료·협업 사항·복구 기준 SHA를 본문에 기록한다. 후보 커밋과 검증 증거에 대한 사용자 승인 및 PR 검토를 거쳐야 main에 병합한다. 직접 push하지 않는다.

## 전환 후 장애 대응

- 로그인 실패, 저장 누락, 권한 위반 또는 잘못된 출력이 확인되면 신규 요청과 관련 쓰기를 중지하고 영향 시각을 기록한다. 전환 플래그를 구현한 경우 끄고 기존 경로를 확인한다. 현재 독립 실험 서버는 종료만 하면 된다.
- 배포 전환이 필요하면 운영 담당자가 승인된 직전 정상 배포를 선택한다. 이 문서의 SHA와 실제 배포 SHA가 같은지 먼저 확인한다. 코드 변경을 취소해야 하면 최신 main에서 별도 fix 브랜치를 만들고 해당 PR만 되돌리는 복구 PR을 검증·승인한다. 이후의 무관한 변경은 보존한다.
- 구버전과 데이터가 호환되면 DB를 유지한다. 손상되었거나 호환되지 않으면 C 담당자가 현재 상태를 추가 보존하고 격리 환경에서 시점 복구 후 신규 저장본 등 변경분과 자산 참조를 대조한다. 데이터 손실 범위와 복구 승인 없이는 운영 DB를 덮어쓰지 않는다.
- 복구 후 기존 사용자 경로, 데이터 건수·소유권, 파일 접근, 오류율을 확인하고 배포 SHA와 복구 결과를 기록한다.
