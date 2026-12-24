// PHASE11.md 4장의 "디자인 선택 가이드"를 Helium에 보내는 짧은 선택지로 옮긴 것입니다.
// 고정 템플릿이 아닙니다. 재료나 고명을 적지 않고 모양, 움직임, 빛, 색만 다룹니다.
const industries = [
  {
    id: "burger-chicken",
    match: /버거|치킨|통닭|강정|핫도그|샌드위치|토스트|burger|chicken/i,
    appeal: "stacked height, crisp edges, generous volume",
    color: "one saturated primary against its opposite, or near-black with a single loud accent",
    lettering: "oversized compact blocks, or heavy strokes stacked with the same rhythm as the subject",
    space: "low camera that makes the subject monumental, or a crop where type and subject compete for height",
  },
  {
    id: "bunsik",
    match: /떡볶이|순대|튀김|김밥|라볶이|만두|분식|어묵/,
    appeal: "gloss, plump volume, street energy",
    color: "deep green or navy against vivid red, a pale ground with one loud red, or yellow with black",
    lettering: "thick elastic brush with a confident slant, plump blocks, or hand-painted signboard strokes",
    space: "bold corner crop, straight-down view, or one powerful curve that starts at the vessel edge",
  },
  {
    id: "noodle-western-japanese",
    match: /파스타|피자|스테이크|리조또|라멘|우동|소바|초밥|스시|돈카츠|돈까스|pasta|pizza/i,
    appeal: "surface sheen, strand rhythm, crisp or precise edges",
    color: "olive green with ivory, burgundy, indigo with vermilion, or a bright yellow field",
    lettering: "classic high-contrast strokes, a sturdy woodcut construction, or a vertical setting",
    space: "strands caught mid-lift from a low angle, a tight crop on the surface, or strand movement continued by a letter stroke",
  },
  {
    id: "korean-meal",
    match: /국밥|찌개|탕(?![가-힣])|국수|냉면|비빔밥|덮밥|정식|갈비|삼겹|불고기|한식|백반|전골|칼국수|죽(?![가-힣])/,
    appeal: "clear depth, springy or tender surfaces, a clean generous portion",
    color: "ink with off-white, indigo, ochre, or a clear blue-gray",
    lettering: "forceful brush, woodcut, dignified high-contrast strokes, or a vertical setting",
    space: "a low close three-quarter crop, the defining part lifted by a utensil, or a large bright vessel entering from one edge",
  },
  {
    id: "bakery-dessert",
    match: /빵|크루아상|크로와상|베이글|케이크|케익|도넛|쿠키|타르트|마카롱|빙수|아이스크림|디저트|베이커리|와플|스콘/,
    appeal: "visible layers, a tender cut face, baked or soft surface tone",
    color: "cool pastel against warm brown, pale ground with deep brown, or a single quiet pastel",
    lettering: "sharp high-contrast calligraphic strokes, soft tapered serifs, or a delicate hand",
    space: "diagonal subject on a simple plane, a line that repeats the layer rhythm, or a very large single object",
  },
  {
    id: "drink-cafe",
    match: /라떼|커피|아메리카노|에이드|주스|스무디|밀크티|음료|카페|티\b|latte|coffee/i,
    appeal: "transparency, inner layers, the flow of liquid mixing",
    color: "tone-on-tone from the drink itself, a clear complementary pair, or a pale ground with deep type",
    lettering: "flowing brush with long tapers, rounded high-contrast strokes, or a slim modern construction",
    space: "vessel set off-center with type claiming the other side, a long cast shadow, or curved color planes",
  },
]
// 표에 없는 업종은 고정된 답 대신 질문을 줍니다.
const open = {
  id: "open",
  appeal: "find the most craveable instant of this menu, then name its shape and movement",
  color: "pick one strategy: tone-on-tone, complementary, warm against cool, light against dark, or one accent",
  lettering: "derive stroke weight, terminals and slant from that shape and movement",
  space: "choose the camera and crop that make that instant largest, then give type the opposite weight",
}
const purposes = [
  {
    id: "notice",
    match: /휴무|영업 ?시간|공지|안내문|안내 포스터|예약 안내|이전 안내/,
    order: "The notice itself first, then date or time, then the rest. Legibility outranks spectacle. Type and color planes alone may carry it, never invent food.",
  },
  {
    id: "promotion",
    match: /할인|행사|이벤트|특가|증정|세트/,
    order: "The approved offer wording first as artwork, then the subject, then every approved condition. Never imply an amount that was not supplied.",
  },
  {
    id: "launch",
    match: /신메뉴|출시|새로 나온|새 메뉴/,
    order: "Subject and menu name first, then the approved launch word as a small companion of the lettering, then price. Never translate the launch word.",
  },
  {
    id: "menu",
    match: /.*/,
    order: "Subject and menu name share first place, price follows at once. There is nothing else, so give the whole sheet to those two.",
  },
]
export function guideFor(memo, copy = "") {
  // 표시 문구(상품명)를 먼저 봅니다. 메모의 '카페에서 파는 크루아상' 같은 장소 표현에 끌려가지 않게 합니다.
  const industry =
    industries.find(({ match }) => match.test(copy)) ??
    industries.find(({ match }) => match.test(memo)) ??
    open
  const purpose = purposes.find(({ match }) => match.test(memo + "\n" + copy))
  const { match: _industry, ...options } = industry
  return {
    industry: options.id,
    purpose: purpose.id,
    note: "Options to choose from, combine or reject with a reason. Not a template. Never repeat one fixed combination.",
    options: {
      appeal: options.appeal,
      color: options.color,
      lettering: options.lettering,
      space: options.space,
      connection:
        "letter stroke extended to the subject, subject overlapping a letter edge, shared cast shadow, a color plane cut from the subject contour, one flowing band, or a tense near-touch",
      finish: "matte paper, faint print grain, clean flat color, natural light shadow, or dry brush edges",
    },
    order: purpose.order,
  }
}
