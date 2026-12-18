// 팀 프롬프트 원문 → 실행용 영어 문장 (B 담당)
//
// 원문은 templates/teamImagePromptSources.ts 에 글자 그대로 있고, 여기는 모델에 보낼 영어 번역입니다.
// 경민님·현진님이 확인할 수 있도록 원문 문장과 번역을 나란히 주석으로 남겼어요.
// 번역을 고칠 때는 원문 파일은 그대로 두고 이 파일만 고쳐 주세요.
import type { DesignMoodId } from "../../templates/designMoodPalettes"

// ───────────────────────── 경민님 "텍스트로 음식 사진 만들기" (textToFoodOriginal) ─────────────────────────
//
// 원문: 카페·식당 홍보용 사실적인 고급 음식 사진을 생성하라.
// 번역: Create a realistic, premium food photograph for promoting a cafe or restaurant.
//
// 원문: 음식: ( ). 형태·수량: ( ). 재료: ( ). 질감: ( ). 필수·제외 조건: ( ).
//       무드: ( ). 배경·색감: ( ). 소품: ( ). 비율: ( ). 각도: ( ). 배치: ( ).
// 번역: Food: … Shape and quantity: … Ingredients: … Texture: … Required or excluded details: …
//       Mood: … Background and color: … Props: … Aspect ratio: … Camera angle: … Placement: …
//       → 빈칸은 buildImagePrompt 가 채웁니다. 사장님이 적은 값이 있는 칸만 넣고, 비어 있는 칸은 넣지 않아요.
//         (대신 아래 noInvention 한 줄로 "주인공(음식·상품) 자체는 말하지 않은 것을 지어내지 말 것"을 알려요.
//          소품은 Props 줄의 "최소한만" 지시를 따르므로 noInvention 에서는 뺐어요)
//
// 원문: 부드러운 측면 자연광과 자연스러운 접촉 그림자, 선명한 음식 질감으로 먹음직스럽게 표현하라.
// 번역: Render it appetizing with soft natural side light, natural contact shadows, and crisp food texture.
//       (무드가 어두운 스튜디오 조명을 고르면 그 무드의 조명을 따르도록 한 구절을 덧붙였어요)
//
// 원문: 지정한 재료·형태·수량을 지키고 다른 재료나 장식은 추가하지 마라.
// 번역: Keep the specified ingredients, shape, and quantity, and do not add other ingredients or garnish.
//
// 원문: 비대칭 구도와 배경에 이어지는 여백을 유지하라.
// 번역: Keep an asymmetric composition with open space that continues into the background.
//
// 원문: 과도한 광택·채도, 플라스틱 질감, 형태 왜곡, 글자·로고·워터마크 금지.
// 번역: No excessive gloss or saturation, plastic-looking texture, distorted shapes, text, logos, or watermarks.
//
// 원문: 이걸 참고해서 이미지 만들어줘  → 실행용에서는 뺐어요 (사람에게 하는 말이라서).
export const foodDescriptionPrompt = {
  intro: "Create a realistic, premium food photograph for promoting a cafe or restaurant.",
  subjectLabel: "Food",
  rendering:
    "Render it appetizing with soft natural side light (or the selected mood's lighting where it calls for a controlled studio setup), natural contact shadows, and crisp food texture.",
  fidelity: "Keep the specified ingredients, shape, and quantity, and do not add other ingredients or garnish.",
  noInvention: "For the food itself, do not invent ingredients, quantities, toppings, or decorations that the user did not mention.",
  composition: "Keep an asymmetric composition with open space that continues into the background.",
  avoid: "No excessive gloss or saturation, plastic-looking texture, distorted shapes, text, logos, or watermarks.",
} as const

// ───────────────────────── 경민님 "일반 사진 → 상업 사진 보정" (lowQualityFoodOriginal) ─────────────────────────
// 4단계 사진 탭 "상업 사진처럼 보정" 의 카페·식당용 지시입니다. (그 밖의 가게는 현진님 원문 = reference-product)
//
// 원문: 첨부 사진을 카페·식당 홍보용 포스터에 어울리는 고급스러운 상업 사진으로 개선하라.
// 번역: Improve the attached photo into a premium commercial photograph suited to a cafe or restaurant promotional poster.
//
// 원문: 별도 지정이 없으면 A4 세로 비율로 구성한다.
// 번역: (바꿈) Compose it in the {사진 칸 비율} aspect ratio of the poster's photo slot.
//       → 포스터의 사진 칸 비율이 "별도 지정"이라서, A4 대신 그 칸 비율을 넣어요.
//
// 원문: 사진에 맞춰 프렌치 시크·미니멀·세련·클래식 중 가장 적합한 무드를 하나 선택한다.
// 번역: (바꿈) Match the poster's selected mood: {포스터에서 고른 무드·팔레트}
//       → 사장님이 3단계에서 고른 무드·팔레트를 따라야 포스터와 사진 분위기가 어긋나지 않아서 바꿨어요.
//
// 원문: 음식·음료·제품의 실제 형태, 재료, 수량과 특징은 유지하면서 어둡거나 산만한 사진도 자연스럽고 먹음직스럽게 정돈한다.
// 번역: Keep the actual shape, ingredients, quantity, and distinctive features of the food, drink, or product,
//       including its cup, plate, or packaging, while tidying even a dark or cluttered photo so it looks natural and appetizing.
//       → "컵·접시·포장도 상품의 일부"를 덧붙였어요.
//
// 원문: 주인공이 돋보이도록 촬영 각도, 원근, 크롭과 배치를 조절한다.
// 번역: (줄임) Adjust the crop and placement so the subject stands out; correct perspective only subtly and keep the original camera angle.
//       → 진짜 상품 보호 때문에 줄였어요. 각도·원근을 크게 바꾸면 AI가 상품을 새로 그려서
//         딸기 개수·컵 모양 같은 실제 모습이 달라질 수 있어요. 그래서 크롭·배치 + 원근 살짝만 허용합니다.
//
// 원문: 비대칭 구도와 충분한 여백으로 시선 흐름을 만들고, 추후 홍보 정보를 배치할 깨끗한 공간을 확보한다.
// 번역: Use an asymmetric composition with ample open space to guide the eye, leaving clean space for promotional information to be placed later.
//
// 원문: 핵심 재료나 제품이 잘리는 크롭은 피한다.
// 번역: Avoid crops that cut off key ingredients or the product.
//
// 원문: 부드러운 측면 자연광, 은은한 그림자, 절제된 하이라이트로 질감과 입체감을 살린다.
// 번역: Bring out texture and depth with soft natural side light, subtle shadows, and restrained highlights.
//
// 원문: 노출·화이트밸런스를 보정하고 음식 본연의 색을 유지한다.
// 번역: Correct exposure and white balance while keeping the food's natural colors.
//
// 원문: 배경의 잡동사니·얼룩·불필요한 반사는 정리하고, 차분한 색감과 단순한 소재로 통일한다.
// 번역: Clean up background clutter, stains, and unwanted reflections, and unify the scene with calm colors and simple materials.
//
// 원문: 과한 채도, 강한 필터, 플라스틱 같은 질감, 인위적인 광택·김·보케, 과도한 소품은 피한다.
// 번역: Avoid excessive saturation, heavy filters, plastic-looking texture, artificial gloss, steam, or bokeh, and too many props.
//
// 원문: 실제 판매 상품을 다르게 보이게 만드는 재료·양·장식은 추가하지 않는다.
// 번역: Do not add ingredients, portions, or decorations that would make the actual product look different from what is sold.
//
// 원문: 전문 푸드 촬영처럼 자연스럽고 정제된 이미지로 완성하라.
// 번역: Finish it as a natural, refined image like professional food photography.
//
// 원문: 텍스트·로고는 별도 지시에 따른다.
// 번역: (바꿈) Do not add any text, logos, or watermarks. → 포스터 글자·로고는 따로 올라가므로 사진에는 넣지 않아요.
//
// (덧붙임) 진짜 상품 보호: 라벨·인쇄·원래 색 유지, 새 재료·토핑·장식 금지 → preserve 한 줄
export const foodEnhancePrompt = {
  intro: "Improve the attached photo into a premium commercial photograph suited to a cafe or restaurant promotional poster.",
  aspectRatio: (ratio: string) => `Compose it in a ${ratio} aspect ratio to fit the poster's photo slot.`,
  moodLabel: "Match the poster's selected mood",
  fidelity:
    "Keep the actual shape, ingredients, quantity, and distinctive features of the food, drink, or product, including its cup, plate, or packaging, while tidying even a dark or cluttered photo so it looks natural and appetizing.",
  preserve:
    "Keep existing labels, printed marks, and the subject's original colors exactly as they are. Do not add new ingredients, toppings, garnish, or decorations.",
  framing: "Adjust the crop and placement so the subject stands out; correct perspective only subtly and keep the original camera angle.",
  composition:
    "Use an asymmetric composition with ample open space to guide the eye, leaving clean space for promotional information to be placed later. Avoid crops that cut off key ingredients or the product.",
  lighting: "Bring out texture and depth with soft natural side light, subtle shadows, and restrained highlights.",
  color: "Correct exposure and white balance while keeping the food's natural colors.",
  cleanup: "Clean up background clutter, stains, and unwanted reflections, and unify the scene with calm colors and simple materials.",
  avoid: "Avoid excessive saturation, heavy filters, plastic-looking texture, artificial gloss, steam, or bokeh, and too many props.",
  noAddition: "Do not add ingredients, portions, or decorations that would make the actual product look different from what is sold.",
  finish: "Finish it as a natural, refined image like professional food photography.",
  noText: "Do not add any text, logos, or watermarks.",
} as const

// ───────────────────────── 음식이 아닌 상품 (소매점 등) ─────────────────────────
// 경민님 원문과 같은 빈칸 구조를 쓰고, "먹음직스럽게·식재료" 문장 대신
// 현진님 원문(commercialProductOriginal)의 조명·품질 문장을 씁니다.
//
// 현진님 원문: Professional commercial photography lighting. Large diffused softbox, gentle fill light,
//             controlled highlights, realistic ambient occlusion, and physically plausible contact shadows.
// 현진님 원문: Photorealistic commercial photography. Natural material rendering, refined color grading,
//             clean separation between subject and background, realistic texture and depth.
export const productDescriptionPrompt = {
  intro: "Create a realistic, premium commercial product photograph for promoting a small shop.",
  subjectLabel: "Product",
  rendering:
    "Use professional commercial photography lighting: a large diffused softbox, gentle fill light, controlled highlights, realistic ambient occlusion, and physically plausible contact shadows. " +
    "Photorealistic commercial photography with natural material rendering, refined color grading, clean separation between subject and background, and realistic texture and depth.",
  fidelity: "Keep the specified product, shape, materials, and quantity, and do not add other products or decorations.",
  noInvention: "For the product itself, do not invent materials, quantities, attachments, or decorations that the user did not mention.",
  composition: "Keep an asymmetric composition with open space that continues into the background.",
  avoid: "No excessive gloss or saturation, plastic-looking texture, distorted shapes, text, logos, or watermarks.",
} as const

// 업종을 모를 때(subjectKind 없음): 음식·상품 어느 쪽 말도 쓰지 않는 기본형. 조명·품질은 현진님 문장.
export const generalDescriptionPrompt = {
  intro: "Create one realistic commercial image that faithfully depicts the user's subject.",
  subjectLabel: "Subject",
  rendering: productDescriptionPrompt.rendering,
  fidelity: "Keep the specified subject, shape, and quantity, and do not add other items or decorations.",
  noInvention: "For the subject itself, do not invent parts, quantities, or decorations that the user did not mention.",
  composition: productDescriptionPrompt.composition,
  avoid: productDescriptionPrompt.avoid,
} as const
// noInvention: 주인공 자체(음식: 재료·수량·토핑·장식 / 상품: 재질·수량·부속·장식)만 지어내지 않게 하는 한 줄.
// 소품은 Props 줄("최소한만")이 맡아서 서로 부딪히지 않아요.

// ───────────────────────── 경민님 Figma 무드 → 사진용 분위기·질감 ─────────────────────────
// 원문(templates/figmaMoodPromptSources.ts)은 "포스터 디자인" 지시라서 글씨체·그리드·헤드라인·레이아웃·
// 일러스트·"Vertical 4:5 format" 은 빼고, 사진에 쓸 수 있는 분위기·조명·질감만 무드 단위로 모았어요.
// - 팔레트 번호와는 연결하지 않아요. (Figma 순서와 PPT 팔레트 순서가 달라서) 색은 고른 팔레트가 정합니다.
// - 원문이 비어 있는 maximal 2번째(135:106)·dark 1번째(135:17)는 나머지 두 문장으로만 만들었어요. (경민님께 원문 요청 중)
export const figmaPhotoMoods = {
  // 135:35 "Clean, rational, and timeless" / 135:36 "calm … soft visual contrast" / 135:37 "Calm, contemporary, and architectural"
  modern: "calm, clean, rational and timeless; soft visual contrast; crisp, architectural restraint with generous negative space",
  // 135:105 "dramatic contrast … energetic" / 135:107 "High energy, youthful, and visually striking … layered color fields"
  maximal: "high-energy, youthful and visually striking; dramatic contrast with layered color fields in the backdrop",
  // 135:83 "subtle paper texture … Fresh, grounded, and calming" / 135:84 "tactile recycled paper textures … Artisanal and welcoming"
  // 135:85 "light organic forms … refreshing, approachable"
  natural: "fresh, grounded, calming, artisanal and welcoming; light organic forms; subtle tactile paper textures",
  // 135:67 "faded ink, and subtle aged paper grain" / 135:68 "old print textures … lively nostalgic atmosphere"
  // 135:69 "film grain, faded color treatment … quiet nostalgia"
  retro: "warm, quiet nostalgia; faded color treatment; subtle aged paper grain, old print texture and analog film grain",
  // 135:18 "intimate, mature, premium atmosphere" / 135:21 "subtle reflective metallic textures … restrained futuristic elegance"
  dark: "intimate, mature and premium with restrained elegance; subtle reflective metallic textures",
  // 135:51 "joyful, whimsical" / 135:52 "playful … lively" / 135:53 "quirky and expressive"
  fresh: "joyful, playful, whimsical and lively; bright, cheerful energy",
} as const satisfies Record<DesignMoodId, string>
