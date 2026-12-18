// AI 사진 손질 기능별 fal 모델 설정 (B 담당)
//
// 모델을 바꾸고 싶으면 이 파일만 고치면 돼요.
// - model : fal 모델 이름 (https://fal.ai/models/<모델이름>)
// - input : image_url 말고 같이 보낼 옵션 (모델마다 다름 → https://fal.ai/models/<모델이름>/llms.txt 참고)
// 모든 후보 모델은 결과를 { image: { url, ... } } 모양으로 돌려줘요.
// 가격은 2026-11 기준 fal 페이지에서 확인한 값이에요. 바뀔 수 있으니 fal 대시보드에서 다시 확인하세요.

export type AiPhotoFeature = "remove-bg"

type FalModelSetting = {
  model: string
  input: Record<string, unknown>
}

export const AI_PHOTO_MODELS: Record<AiPhotoFeature, FalModelSetting> = {
  // ── 로고 배경 지우기 (누끼) → 배경이 투명한 PNG ──
  // ✅ 기본값 "fal-ai/birefnet": 사용한 계산 시간(초)만큼 요금. 한 장에 몇 초면 끝나서 가장 저렴한 편.
  //    로고의 가는 글씨가 배경으로 지워지지 않도록 "General Use (Heavy)" 를 써요. (Light 보다 계산 시간이 조금 더 걸림)
  //    (fal 페이지에 초당 가격이 "$0"으로 표시돼 정확한 금액은 대시보드 사용 내역에서 확인 필요)
  //    옵션: model "General Use (Light)" | "General Use (Heavy)" | "Portrait", output_format "png" | "webp" | "gif"
  //  후보 "fal-ai/bria/background/remove": 한 장에 $0.018 (prompt 넣으면 $0.03). 가격이 고정이라 예측은 쉬움.
  //    → 바꾸려면: { model: "fal-ai/bria/background/remove", input: {} }
  "remove-bg": {
    model: "fal-ai/birefnet",
    input: { model: "General Use (Heavy)", output_format: "png" },
  },
  // (기록) 2026-12 까지 "화질 올리기"는 fal-ai/esrgan(2배 키우기, /api/ai/upscale)이었어요. "상업 사진처럼 보정"으로 바뀌며 지웠어요.
}

// ── 상업 사진처럼 보정 (사진을 넣고 고치기) ──
// ✅ "google/nano-banana-3/edit": 토큰 단위 요금 (2026-12 fal 문서 확인)
//    결과 이미지 100만 토큰당 $35.29, 입력(글자·사진) $1.76, 생각(thinking) $8.82. 해상도별 1장 가격은 문서에 없어서
//    실제 금액은 결과의 usage.cost 로 서버 로그에만 남겨요.
//    입력 이름: prompt, image_urls, aspect_ratio, resolution("1K"|"2K"|"4K"|"8K"), num_images, output_format, thinking_level
//    결과: { images: [{ url, width, height, ... }], usage: { cost } }
//    → https://fal.ai/models/google/nano-banana-3/edit/api
export const AI_ENHANCE_MODEL = {
  model: "google/nano-banana-3/edit",
  input: { resolution: "2K", num_images: 1, output_format: "png", thinking_level: "medium", limit_generations: true },
} as const

// ── 예시 사진 만들기 (글자 설명 → 사진) ──
// ✅ "google/nano-banana-3": 토큰 단위 요금. 1K 한 장에 약 $0.04 (fal 문서 예시 기준, 2026-12 확인)
//    실제 금액은 결과의 usage.cost 로 서버 로그에만 남겨요.
//    입력 이름: prompt, aspect_ratio, resolution("1K"|"2K"|"4K"|"8K"), num_images, output_format, thinking_level
//    결과: { images: [{ url, ... }], usage: { cost } }
//    → https://fal.ai/models/google/nano-banana-3/api
export const AI_GENERATE_MODEL = {
  model: "google/nano-banana-3",
  input: { resolution: "1K", num_images: 1, output_format: "png", thinking_level: "medium" },
} as const

/** nano-banana-3 가 받는 비율 (auto 와 아주 긴 비율 8:1·1:8 은 사진 칸에 맞지 않아 뺐어요) */
export const AI_GENERATE_ASPECT_RATIOS = [
  "21:9", "16:9", "3:2", "4:3", "5:4", "1:1", "4:5", "3:4", "2:3", "9:16", "4:1", "1:4",
] as const

export type AiGenerateAspectRatio = (typeof AI_GENERATE_ASPECT_RATIOS)[number]
