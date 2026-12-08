// Team prompt originals. Keep these verbatim when adapting them for execution.
export const commercialProductOriginal = {
  author: "권현진",
  source: "팀 단톡방, 2026-11-02",
  purpose: "reference-product",
  text: `TASK
Transform the provided product photograph into a premium commercial advertising photograph.

SOURCE OF TRUTH
Use the supplied product image as the authoritative reference.

SUBJECT
{{PRODUCT_DESCRIPTION}}

PRESERVATION
Preserve the original product identity, silhouette, proportions, packaging design, distinctive visual details, and recognizable materials.

Keep all existing brand marks and printed labels consistent with the source.

Small improvements to lighting, color balance, clarity, and reflections are allowed.

Do not redesign the product, invent new packaging features, change ingredient types, or introduce new branding.

COMPOSITION
{{COMPOSITION}}

STUDIO LIGHTING
Professional commercial photography lighting.
Large diffused softbox, gentle fill light, controlled highlights, realistic ambient occlusion, and physically plausible contact shadows.

BACKGROUND AND ART DIRECTION
{{BACKGROUND_STYLE}}

{{POSTER_REFERENCE_INSTRUCTIONS}}

VISUAL QUALITY
Photorealistic commercial photography.
Natural material rendering, refined color grading, clean separation between subject and background, realistic texture and depth.

OUTPUT
A polished, professional advertising image ready for graphic design and poster placement.

Do not generate advertising slogans, extra typography, watermarks, or unrelated objects.`,
} as const

export const lowQualityFoodOriginal = {
  author: "박경민",
  source: "디자인팀 Figma (팀이 제공한 원문)",
  purpose: "low-quality-food-reference",
  text: `첨부 사진을 카페·식당 홍보용 포스터에 어울리는 고급스러운 상업 사진으로 개선하라. 별도 지정이 없으면 A4 세로 비율로 구성한다. 사진에 맞춰 프렌치 시크·미니멀·세련·클래식 중 가장 적합한 무드를 하나 선택한다. 음식·음료·제품의 실제 형태, 재료, 수량과 특징은 유지하면서 어둡거나 산만한 사진도 자연스럽고 먹음직스럽게 정돈한다. 주인공이 돋보이도록 촬영 각도, 원근, 크롭과 배치를 조절한다. 비대칭 구도와 충분한 여백으로 시선 흐름을 만들고, 추후 홍보 정보를 배치할 깨끗한 공간을 확보한다. 핵심 재료나 제품이 잘리는 크롭은 피한다. 부드러운 측면 자연광, 은은한 그림자, 절제된 하이라이트로 질감과 입체감을 살린다. 노출·화이트밸런스를 보정하고 음식 본연의 색을 유지한다. 배경의 잡동사니·얼룩·불필요한 반사는 정리하고, 차분한 색감과 단순한 소재로 통일한다. 과한 채도, 강한 필터, 플라스틱 같은 질감, 인위적인 광택·김·보케, 과도한 소품은 피한다. 실제 판매 상품을 다르게 보이게 만드는 재료·양·장식은 추가하지 않는다. 전문 푸드 촬영처럼 자연스럽고 정제된 이미지로 완성하라. 텍스트·로고는 별도 지시에 따른다.`,
} as const

export const textToFoodOriginal = {
  author: "박경민",
  source: "디자인팀 Figma (팀이 제공한 원문)",
  purpose: "from-description",
  text: `카페·식당 홍보용 사실적인 고급 음식 사진을 생성하라. 음식: ( ). 형태·수량: ( ). 재료: ( ). 질감: ( ). 필수·제외 조건: ( ). 무드: ( ). 배경·색감: ( ). 소품: ( ). 비율: ( ). 각도: ( ). 배치: ( ). 부드러운 측면 자연광과 자연스러운 접촉 그림자, 선명한 음식 질감으로 먹음직스럽게 표현하라. 지정한 재료·형태·수량을 지키고 다른 재료나 장식은 추가하지 마라. 비대칭 구도와 배경에 이어지는 여백을 유지하라. 과도한 광택·채도, 플라스틱 질감, 형태 왜곡, 글자·로고·워터마크 금지. 이걸 참고해서 이미지 만들어줘`,
} as const
