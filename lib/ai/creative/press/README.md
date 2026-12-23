# CLICK 광고 시안 실험

B 담당 로컬 실험이다. /creative와 인증, 저장, 레이어 검증을 우회하는 서비스 엔드포인트를 만들지 않는다. Node 24, 저장소 루트 PowerShell 기준이다.

## 설치와 무과금 검증

```powershell
npm.cmd ci --prefix lib/ai/creative/press --ignore-scripts
node lib/ai/creative/press/setup.mjs
node --import ./lib/ai/creative/loader.mjs --test lib/ai/creative/press/*.test.mjs
```

setup은 Google Fonts 공식 저장소의 ofl 폴더에서 TTF와 OFL 원문을 받고 hashes.json과 대조한다. 출처 파일이나 라이선스가 바뀌면 재검토한다. [SIL OFL](https://openfontlicense.org/open-font-license-official-text/)은 상업 작업 및 임베딩을 허용한다. 폰트를 별도 상품으로 판매하지 않는다. 재배포 시 저작권과 라이선스를 유지한다. 편집용 SVG는 원본 글꼴 데이터와 라이선스를 함께 포함해 용량이 크다.

한글은 Gothic A1 Regular·ExtraBold, Gowun Batang Bold, Song Myung, Black Han Sans, Gaegu Bold, Nanum Brush Script, Jua를 쓴다. DM Serif Display는 영문 전용이다. 이 샘플의 한글과 가격은 검증했으며 다른 문구에 없는 글리프는 거부한다.

## 기존 결과 재사용

```powershell
node lib/ai/creative/press/render.mjs studies .tmp-poster-lab/latte-mWAG89
node lib/ai/creative/press/render.mjs C .tmp-press/C-editorial
node lib/ai/creative/press/render.mjs C .tmp-press/C-editorial proof
```

studies는 A의 art.png 한 장을 재배치해 6개의 비교용 proofs를 만든다. 촬영 조건은 동일하다. C 자동 렌더는 그 폴더의 plan.json과 art.png를 사용한다. proof는 첫 C-editorial 사진에 맞춰 사람이 구도와 서체를 지정한 별도 시안이다. 렌더 명령은 해당 파생 파일을 덮어쓰므로 직접 편집한 SVG는 다른 이름으로 저장한다. 생성 원본과 호출 기록은 유지한다.

## 비용이 드는 별도 실험

실제 비용이 발생할 수 있는 예시다. 각 실행 전 예상 비용·호출 수·중단 조건을 확인하고 별도 승인을 받는다. FAL_KEY만 사용하며 C의 LLM과 이미지 생성은 모두 fal 경유다. Google 키나 직접 Google 호출은 사용하지 않는다. B는 fal 이미지 1회, C는 fal Helium 1회와 이미지 1회이며, 자동 재시도·레이어 분리는 없다. CLI 호출 한도는 다른 프로세스와 공유되지 않는다. 실제 비용은 응답의 `usage.cost`만 기록하고, 없으면 미확인으로 둔다. fal의 현재 endpoint 단가는 실행 전에 공식 모델 페이지에서 확인한다.

```powershell
$env:NODE_ENV="development"
$env:CLICK_AI_MODE="live"
$env:CLICK_APPROVED_IMAGE_CALLS="1"
$env:CLICK_APPROVED_LLM_CALLS="1"
$env:CLICK_LLM_PROVIDER="fal-openrouter"
$env:CLICK_GEMINI_MODEL="google/gemini-helium"
```

A 원본 방식은 새 작업 공간에서만 필요하다. 기존 A의 경로가 있으면 위 재사용 명령을 우선한다.

```powershell
node --import ./lib/ai/creative/loader.mjs lib/ai/creative/press/run.mjs A premium --one-image
```

B는 가격과 문구를 포함한 단일 비트맵이다. 오탈자와 가격을 반드시 눈으로 검수한다. 텍스트만 따로 편집할 수 없다.

```powershell
node --import ./lib/ai/creative/loader.mjs lib/ai/creative/press/run.mjs B editorial --one-image
```

For a synthetic MODE B comparison with different menu facts, the exported
`experiment()` accepts an optional sixth `campaign` argument after `send`.
Provide `businessType` (`bakery`, `cafe`, or `restaurant`), `product`, `price`,
`purpose`, the exact `displayCopy` strings, `confirmedDetails`, `synthetic`, and
a custom `direction`. The campaign facts are saved as the plan's copy instead
of being mixed with the default strawberry-latte sample. Never pass external
reference images to the generation request.

### Phase 5 art direction

`director.mjs` contains five synthetic test briefs and the abstract principles
from the visually reviewed references. `planPhase5()` makes exactly one fal
Helium request per invocation: `strategy: "schema"` requests strict structured
JSON; `strategy: "text"` requests plain text and parses JSON locally. It does
not retry or silently switch strategies. Review and validate the saved plan
before using `createImageCampaign()` with MODE B. The resulting Nano Banana 3
prompt creates a complete poster and uses only the exact supplied display
copy. Confirmed visual details are carried separately from design direction.
Actual image calls still require a separately approved call budget.

### Phase 6 reference guidance and masked edits

`reference/phase6-visual-review.json` records 44 gallery images that loaded and
were visually reviewed, plus four unavailable previews that were not analyzed.
The original 213-item catalog is unchanged. `referenceKnowledge.mjs` selects up
to three relevant, abstract principles from the user's product, business,
purpose, mood, and display context. The provider receives only those short
principles and evidence IDs, never the source images, source URLs, or the full
catalog. Image reuse rights remain unverified.

`maskedEdit.mjs` composes a generated PNG only inside a verified binary mask and
copies decoded original pixels everywhere else. It is a local, no-network
utility; it does not call fal or prove that a model can preserve product or
background details inside the mask. Verify its tests with:

```powershell
node --import ./lib/ai/creative/loader.mjs --test lib/ai/creative/referenceKnowledge.test.mjs lib/ai/creative/maskedEdit.test.mjs lib/ai/creative/press/director.test.mjs
```

`phase6.mjs` is a five-campaign, synthetic development batch. It requires one
Helium call, five image calls, zero layer calls, and the explicit
`--approved-phase6` flag. Do not run it before separate cost approval. It saves
each original 3:4 model response, its 5:7 poster crop, prompt, and provider
usage in a new unique `.tmp-press/phase6-*` folder; failures are retained and
the batch stops without retries.

```powershell
$env:NODE_ENV="development"
$env:CLICK_AI_MODE="live"
$env:CLICK_APPROVED_LLM_CALLS="1"
$env:CLICK_APPROVED_IMAGE_CALLS="5"
$env:CLICK_APPROVED_LAYER_CALLS="0"
$env:CLICK_LLM_PROVIDER="fal-openrouter"
$env:CLICK_GEMINI_MODEL="google/gemini-helium"
node --import ./lib/ai/creative/loader.mjs lib/ai/creative/press/phase6.mjs --approved-phase6
```

If Helium planning fails and the approved image budget is still available, the
five image experiments can run from a separately recorded developer-authored
art direction. This mode makes zero Helium calls, validates every plan against
the same schema and supported-fact checks, and records the manual origin in
`review.json`. It is not an automated art-direction success.

```powershell
$env:NODE_ENV="development"
$env:CLICK_AI_MODE="live"
$env:CLICK_APPROVED_LLM_CALLS="0"
$env:CLICK_APPROVED_IMAGE_CALLS="5"
$env:CLICK_APPROVED_LAYER_CALLS="0"
$env:CLICK_LLM_PROVIDER="fal-openrouter"
$env:CLICK_GEMINI_MODEL="google/gemini-helium"
node --import ./lib/ai/creative/loader.mjs lib/ai/creative/press/phase6.mjs --approved-phase6-manual
```

`phase6Edits.mjs` uses only the three saved Phase 5 originals and bounded
rectangular masks for the approved price/title experiments. It saves the source,
mask, red mask preview, raw model output, pixel-preserved edit, difference,
validation, and provider usage in a separate unique folder. It requires three
image calls and no Helium or layer calls, and stops on the first failure.
Run only under the separate approved edit budget:

```powershell
$env:NODE_ENV="development"
$env:CLICK_AI_MODE="live"
$env:CLICK_APPROVED_LLM_CALLS="0"
$env:CLICK_APPROVED_IMAGE_CALLS="3"
$env:CLICK_APPROVED_LAYER_CALLS="0"
$env:CLICK_LLM_PROVIDER="fal-openrouter"
$env:CLICK_GEMINI_MODEL="google/gemini-helium"
node --import ./lib/ai/creative/loader.mjs lib/ai/creative/press/phase6Edits.mjs --approved-phase6-edits
```

If a case has already consumed an API call, the remaining two independent
cases can be run without repeating it by using
`CLICK_APPROVED_IMAGE_CALLS="2"` and
`--approved-phase6-edits-remaining`. Failed run folders remain untouched.

C는 사실 주장과 서체 범위를 확인하고, 이미지 요청 전에 OpenType 글리프 경계로 안전 여백과 텍스트 겹침을 검증한다. 통과한 위치를 생성 프롬프트에 반영하고, 생성 후 실제 상품 위치와 다시 충돌을 검사한다. 사전 검증 실패 시 이미지 호출 없이 중단한다. 사진 생성 뒤 편집 렌더가 실패하면 추가 API를 호출하지 않는다.

```powershell
node --import ./lib/ai/creative/loader.mjs lib/ai/creative/press/run.mjs C editorial --one-plan-one-image
```

.tmp-press/모드-방향 폴더를 예약한다. 이미 존재하면 호출하지 않는다. 다른 폴더나 다른 PC, 이전 posterLab 호출까지 중복 방지하는 서버 장부는 없다. 실패한 폴더도 비용 내역을 확인하기 전에는 제거하지 않는다. 비용이 provider-reported로 저장되지 않으면 실제 fal 내역에서 확인한다. 계정 잔액은 별도 확인한다.

## 편집기 계약

- 배경은 1500×2100 PNG다. 3:4 원본을 5:7로 맞출 때는 중앙 cover crop을 사용해 비율을 늘이거나 찌그러뜨리지 않는다. scene.json은 editorBridge와 같은 600×840 기준으로 각 레이어 x,y,w,h를 0~1, 글자 크기를 높이 대비 비율로 기록한다. 로컬 파일명은 실제 자산 ID가 아니다.
- A 담당은 pressVersion 1의 press 속성, 글리프 배치와 변환, 윤곽·채움, 서체 식별 및 재배치 규칙을 미리보기와 내보내기에서 함께 지원해야 한다. 문자 변경 시 원래 앵커에서 새 경계를 산정하고 상품 보호 영역, 여백, 가격, 조건을 다시 검사한다. 기존 편집기는 이 확장 필드를 해석하지 않는다.
- C 담당은 배경 소유권 검증과 버전별 직렬화, 업로드 허용 형식과 크기 한도를 협의한다. 생성 SVG를 신뢰한 채 페이지에 삽입하지 않는다. 지원 이전에는 로컬 검토용으로만 사용한다.
- poster.svg는 글자별 text 요소다. 단어 단위 재조판은 입력 레이어에서 수행한다. preview.svg는 동일한 글꼴의 윤곽선이고 PNG도 이 윤곽선에서 생성한다. 내장 글꼴을 무시하는 편집 도구는 모양이 달라질 수 있다.
- 한글은 NFC 완성형을 기준으로 한다. 복잡한 조합문자, 필기 연결, 전문 조판의 커닝까지 지원하지 않는다. 가격은 회전·분할·부분 변경하지 않는다. 20단위 안전 여백은 출력소의 실제 도련 또는 CMYK 교정과 다르다.
- 상품 탐지는 매끄러운 배경 속 잔 한 개에 맞춘 수평 명암 경계 추정이다. 재질이 복잡하거나 다른 상품이면 사람이 검토한다. 마스크가 아니므로 전후 가림 효과를 사용하지 않는다. 도형과 자간, 명암 대비의 최종 판단은 사람이 수행한다.

## 레퍼런스 및 심미 검수

Click_Food_213.html 및 CLICK_reference_catalog_213.json은 213개 후보 자료로 존재한다. 카탈로그의 기존 우선 검토군은 18개다. 확인된 시각 자료는 일부뿐이며, 카탈로그에는 여전히 미검수·미승인 항목이 있으므로 점수나 원칙을 임의로 채우지 않는다. handoff.mjs의 principles는 origin=external, approved=true, reviewer와 9개 분석 축이 모두 채워진 기록만 선별한다. 내부 디자인은 업종·목적 분류에만 사용한다. 외부 원본, 로고, 문구, 좌표를 복제하거나 자동 전송하지 않는다.

각 시안을 동일 크기와 실제 매장 관람 거리로 비교한다. 먼저 보이는 요소, 상품과 문자의 연결, 가격 판독, 서체 조합, 밀도와 여백을 평가한다. visualReview.mjs로 작성한 평가표에 관찰 근거를 남긴다. 가격 및 원문 불일치, 재단 위험, 필수 정보 가림은 점수에 관계없이 재작업한다.
