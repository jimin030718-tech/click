import { clientIngredients } from "./facts.mjs"
import { askedInMemo, isAsking, printedPart, readNotes } from "./briefNotes.mjs"

// 금액은 원문에서만 읽는다. 할인액과 판매가는 따로 처리한다.
const digits = "영일이삼사오육칠팔구"
export function amount(value) {
  // 소수 단위는 이진 부동소수점 반올림 없이 원 단위까지 계산한다.
  const decimal = value.match(/^(\d+)\.(\d+)\s*([천만])\s*원$/)
  if (decimal) {
    const places = decimal[3] === "천" ? 3 : 4
    if (decimal[2].length > places) return ""
    const won = Number(decimal[1] + decimal[2].padEnd(places, "0"))
    return Number.isSafeInteger(won) ? won.toLocaleString("ko-KR") + "원" : ""
  }
  let total = 0,
    n = 0
  for (const c of value.replace(/[,원\s]/g, "")) {
    const unit = { 만: 10000, 천: 1000, 백: 100, 십: 10 }[c]
    if (unit) {
      total += (n || 1) * unit
      n = 0
    } else n = n * 10 + (digits.includes(c) ? digits.indexOf(c) : Number(c))
  }
  return (total + n).toLocaleString("ko-KR") + "원"
}
// "13000원이지만 11000원"의 '만'은 조사이므로 "만 11000원"으로 읽지 않는다.
export const money =
  /(?:\d+\.\d+\s*[천만]|\d[\d,]*|(?!(?<=[가-힣])[일이삼사오육칠팔구]?만\s+\d{3})[일이삼사오육칠팔구\d]*[만천백십](?:\s*[일이삼사오육칠팔구만천백십\d])*)\s*원/g
const clarify =
  "‘포스터에 꼭 넣을 문구’에 상품명과 해당 가격 또는 행사 조건을 한 줄씩 적어 주세요. 가격은 생략해도 돼요."
const onlyText =
  "‘포스터에 꼭 넣을 문구’에는 부탁 말고 포스터에 적힐 글만 한 줄씩 적어 주세요. 예: 네이버 영수증 리뷰 시 음료수 1캔 제공"
const exclude =
  /([가-힣A-Za-z]+?)(?:라는 글자|이라는 글자| 문구)?(?:는|은|을|를)?\s*(?:넣지 말|빼고|빼줘|제외|없이|금지)/g

// 긴 날짜·시간 구간을 먼저 찾는다. 범위를 잘라 시작·종료의 의미를 잃지 않는다.
const date = String.raw`(?:\d{4}년\s*)?\d{1,2}월\s*\d{1,2}일`
const day = String.raw`(?:평일|주말|매일|(?:매주\s*)?[월화수목금토일]요일)`
const time = String.raw`(?:(?:오전|오후|아침|저녁|낮|밤)\s*)?\d{1,2}(?:\s*시(?:\s*\d{1,2}\s*분|\s*반)?|:\d{2})`
const range = String.raw`\s*(?:부터|[~～–-])\s*`
// "2027년 1월까지"처럼 일이 없는 날짜. 달만 있으면 기간으로 보지 않고, 부터·까지가 붙을 때만 읽는다.
const month = String.raw`(?:(?:\d{4}|내)년\s*)?\d{1,2}월(?:\s*\d{1,2}일|\s*(?:초|중순|말일?))?`
// "오픈 기념 특가"는 한 덩어리로 둔다.
const occasion = String.raw`(?:그랜드\s*)?(?:오픈|개업|신장개업|리뉴얼|출시|\d+주년)\s*(?:기념\s*)?특가`
const conditionsPattern = new RegExp([
  date + range + String.raw`(?:\d{1,2}월\s*)?\d{1,2}일(?:까지)?`,
  month + range + month + "(?:까지)?",
  date + "(?:부터|까지|만)",
  month + String.raw`\s*(?:부터|까지)`,
  date + "(?:부터|까지|만)?",
  day + range + day + "(?:까지)?",
  `(?:${day}\\s*)?${time}(?:${range}${time}(?:까지)?|\\s*(?:부터|까지|이후|이전|한정))`,
  String.raw`(?:이번\s*달|이달|다음\s*달)\s*(?:초|중순|말일?)\s*까지|월말까지|이번\s*주말|이번 주|오늘만|오늘부터|내일까지`,
  day + "(?:부터|까지|만|\\s*한정)?",
  String.raw`(?:봄|여름|가을|겨울|시즌|계절)\s*한정|선착순\s*\d+\s*(?:명|개|팀|잔)`,
  String.raw`\d+개 구매 시|[가-힣]+ 주문 시|(?:포장|배달|테이크아웃)(?:\s*(?:및|·|과|과 함께)\s*(?:포장|배달))?\s*(?:가능|전용|불가)`,
  String.raw`\d+(?:\.\d+)?\s*%\s*할인|(?:\d+(?:\.\d+)?\s*[천만]|[\d,]+)\s*원\s*할인(?!해|가)|(?<![\d가-힣])[가-힣]+ 증정(?![가-힣]*\s*(?:없|안|아니))|재료\s*소진\s*시\s*(?:조기\s*)?마감|${occasion}|특가|(?<!\d)[12]\s*\+\s*1(?!\d)`,
].join("|"), "g")
function name(text) {
  const candidate = text
    .trim()
    .replace(/[,\s:：]+$/, "")
    .replace(/(?:으로|로)\s+(?=포스터|광고|홍보)/, " ")
    .replace(
      /^(?:(?:우리|저희) (?:가게|카페|매장)(?:에|에서)? |(?:첨부한 |올린 )?사진(?:에 있는| 속) |메뉴는 |신메뉴 |이번 주말 |오늘만 |이번 주 )+/,
      "",
    )
    .split(
      /(?:\s+가격|랑 가격|(?:(?<![볶말절])이|가)?\s*(?:신메뉴|홍보|포스터|포스텨|출시|광고)|[을를]\s+|\s+좀 |[.!?])/,
    )[0]
    .replace(/(?:이야|인데|입니다|이에요|예요|으로|,\s*)$/, "")
    .replace(/야$/, "")
    .trim()
  return candidate &&
    !/할인|\d\s*원$|느낌|만들|주문 시|부탁|세련|글자|빼고|가격|[,%\n]|[가-힣]에\s|\s(?:넣|아주|진짜|엄청|고급|시원|힙|따뜻|귀엽|부탁|해줘|만들)|으로$|하고 싶/.test(
      candidate,
    )
    ? candidate
    : ""
}

// "내가 준 사진은 …", "이 사진은 …"은 메뉴를 소개하는 말이다. "사진은 빼줘" 같은 부탁은 그대로 둔다.
const photoTalk = /(^|[.!?,\n]\s*|\s)(?:(?:내가|제가|저희가|우리가)\s+)?(?:(?:준|보낸|보내드린|드린|올린|올려드린|첨부한|첨부된|찍은|넣은)\s+)?(?:(?:이|그|위|첨부)\s+)?사진(?:은|\s*속\s*(?:메뉴|음식|상품|제품)(?:은|는)|에\s*(?:있는|나온)\s*(?:건|것은|메뉴는|음식은))\s+(?!빼|넣|쓰|써|사용|없|제외|금지|참고|그대로|안\s|못\s|따로|나중|꼭|크게|작게|가운데|배경)/g
// 문장 조각이 이름에 섞였으면 메뉴 이름을 잘못 읽은 것이다.
const fragment = /^(?:은|는|이|가|을|를|에|에는|도|의|로|으로|와|과|랑|만|까지|부터)\s|(?:^|\s)(?:이벤트로|행사로|특가로|할인해서|이지만|지만|이었지만|였지만|인데요?|이었는데|였는데|현재|지금은?|원래는?|기존|그런데|근데|하지만)(?=\s|$)|(?:지만|인데|는데)$|(?:[하있롭쁘럽]게|감성|분위기|스타일|무드|느낌)$/

// ---- "치킨 가라아게 3조각과 함께 나오는 세트" ----
const unit = "(?:조각|개|알|잔|마리|그릇|접시|인분|줄|병|캔|컵|장|봉지|판|팩)"
const count = String.raw`(?:\d+|한|두|세|네|다섯|여섯)`
const together = "(?:함께|같이)"
const setTalk = new RegExp(
  String.raw`${together}\s*(?:나오|나옵|나와|나가|나갑|드리|드려|드립|제공|구성|주는|줍니다|줘요|드시|먹는)|` +
  String.raw`${count}\s*${unit}(?:[을를이가도과와])?\s*포함|세트`,
)
/** 이름과 수량을 모두 분명히 읽었을 때만 돌려준다. 여러 구성품이나 수량 없는 말은 추측하지 않는다. */
function readSetItem(memo, conditions, title) {
  let text = memo.replace(money, "|")
  for (const condition of conditions) text = text.replace(condition, "|")
  const found = [...text.matchAll(new RegExp(
    String.raw`([^|.!?,\n]*?)\s*(${count}\s*${unit})(?:과|와|이랑|랑|하고|을|를|이|가)?\s*(?:(?:${together}|포함)(?:\s*(?:나오는|나가는|드리는|주는|제공되는|제공하는|구성된|구성한|된|한))?\s*)?세트`, "g"))]
  if (found.length !== 1) return ""
  let item = found[0][1].replace(/^\s*(?:(?:에는?|으로|로|은|는|현재|지금|이제)\s+)+/, "").trim()
  for (const particle of ["에다가", "에다", "에", "이랑", "랑", "과", "와", "하고"])
    if (title && item.startsWith(title + particle + " ")) item = item.slice((title + particle).length).trim()
  return item && menuName(item) === item && !/\d/.test(item) && !fragment.test(item)
    ? item + " " + found[0][2].replace(/\s+/g, " ") + " 세트" : ""
}

// ---- 사장님 말투에서 메뉴 이름 찾기 ----
// 메뉴 이름을 가리키는 말(나왔어요, 가격은 …)이 있을 때만 읽는다. 후보가 서로 다르면 고르지 않고 되묻는다.
const ending = String.raw`(?:[아어여해]요|(?:에|예|네|세|데|게|걸|거든|려|봐|줘|돼|와|가|구)요|니다|니까|(?:는|은|인|한|던)데|거든|[있없]어|[았었였했됐왔났갔]\S{1,3}|팔아|[있하이]고|[라해아어워와여려져]서|이라|면서)`
// 이름으로 보기 어려운 글: 인사, 문장, 가게 소개
const sentence = new RegExp(
  String.raw`안녕|반갑|반가|수고|고생|감사|고맙|여보세요|부탁|문의|처음(?!처럼)|사장(?:님|입|이)|[~^!?ㅎㅋㅠㅜ]` +
  String.raw`|\S*${ending}(?=\s|$)|\S(?:에서|에게|에는)(?=\s|$)` +
  String.raw`|(?:^|\s)(?:저희|저는|제가|여기|이번에?|혹시|드디어|이제|요즘|오늘|새로|그리고|직접|(?:가게|카페|매장|식당)\S?)(?=\s)`,
)
// 메뉴 이름 바로 앞까지의 꾸밈말. 마지막 하나까지 떼어 낸다.
const leading = new RegExp(String.raw`^.*(?:^|\s)(?:\S*(?:에서|에게|에는|에선|에도|부터|까지|마다|으로|만든|담은|넣은|나온|메뉴로|가게|카페|매장|식당|빵집|분식집|${ending})|\S+(?:은|는|도|께|에|의|을|를)|저희|우리|저는|제가|여기|이번|새|새로|새로운|드디어|이제|요즘|오늘|내일|직접|정성껏|열심히|매일|아주|정말|진짜|너무|또|그리고|혹시|신메뉴|신상|메뉴|대표|인기|이|그)(?=\s)`)
const generic = /(?:적인|스러운|있는|하는|한|좋은|예쁜)$|(?:^|\s)(?:신?메뉴|신상|신제품|제품|상품|음식|음료|디저트|가격|정가|행사|이벤트|할인|포스터|홍보|광고|전단지?|사진|로고|거|것|걸|게|뭐|하나|여러|장사|영업|오픈|포장|배달|손님\S*|\S*(?:카페|가게|식당|매장|분식집|빵집|역|근처|앞|옆))$/
// 이름이 될 수 없는 말만 있는 경우: "카페", "이 사진", "3마리"
const notName = /^(?:(?:평일|주말|매일)\s*)?(?:점심|저녁|아침|런치|디너|평일|주말|포장|배달|매장|테이크아웃|학생|회원|현금|안내문?|공지|휴무|예약|주문|문의)(?:\s*시간)?(?:만|엔|에는?|은|는|시|이면)?$|^(?:(?:이|그|저|제|저희|우리|첨부|올린)\s*)?(?:이번에?|이번엔|드디어|새로|오늘|요즘|신?메뉴|신상|제품|상품|음식|음료|디저트|가게|카페|매장|식당|사진|로고|가격|하나|봄|여름|가을|겨울|시즌|연말|크리스마스)$|^(?:한|두|세|네|다섯|열|\d+)\s*(?:개|잔|마리|그릇|판|접시|조각|인분|줄|봉지|팩|병|컵|장)(?:에|당|씩)?$/
const selling = String.raw`(?:(?:새로|이번에|막|처음|직접|새롭게|오늘|드디어)\s+)*(?:나왔|나와|나옵|출시|개시|선보|론칭|런칭|시작|추가|준비했|내놨|내놓|만들었)`
const copula = "(?:이에요|예요|에요|입니다|이고|인데|이라고|라고|이야|야)"

// 받침을 보고 조사만 뗀다. "떡볶이", "계란말이"의 '이'는 이름의 일부다.
function dropParticle(text) {
  const [, stem, particle] = text.match(/^(.*?[가-힣])(은|는|이|가|을|를|도|으로|로)$/) ?? []
  if (!stem || (particle === "이" && /[볶말절]$/.test(stem))) return text
  const closed = (stem.charCodeAt(stem.length - 1) - 0xac00) % 28 > 0
  const fits = { 은: closed, 이: closed, 을: closed, 으로: closed, 는: !closed, 가: !closed, 를: !closed }
  return fits[particle] ?? true ? stem : text
}
function menuName(text) {
  let value = text.replace(/^[,\s]+|[,\s:]+$/g, "")
  value = dropParticle(value.replace(leading, "").replace(/\s*(?:이라는|라는|이라고|라고|\s팔기)$/, "").trim())
  if (value.length > 20 || value.split(/\s+/).length > 4 || !/[가-힣A-Za-z]{2}/.test(value)) return ""
  if (/[₩\n%"“”‘’']/.test(value) || sentence.test(value) || generic.test(value) || notName.test(value)) return ""
  // 둘 이상을 묶어 말하면 가격의 대상이 모호하다.
  if (/(?:랑|하고|와|과|및)\s+\S/.test(value) && !/세트|묶음|콤보|모둠/.test(value)) return ""
  return value
}
function spokenTitle(memo, conditions) {
  let text = memo.replace(money, " ₩ ")
  for (const condition of conditions) text = text.replace(condition.replace(money, " ₩ "), " , ")
  const clauses = text
    .split(new RegExp(String.raw`[.!?~\n,ㅎㅋㅠㅜ^()]+|(?<=\S${ending})\s+`))
    .map((clause) => clause.replace(/\s+/g, " ").trim())
    .filter(Boolean)
  // 새로 나온 메뉴와 가격이 붙은 메뉴를 먼저 믿는다. 그다음 파는 메뉴, 마지막으로 홍보할 메뉴를 본다.
  const strong = [], sold = [], wanted = []
  const read = (list, clause, pattern) => {
    const name = menuName(clause.match(pattern)?.[1] ?? "")
    if (name) list.push(name)
  }
  for (const clause of clauses) {
    read(strong, clause, new RegExp("^(.+?)\\s+" + selling))
    read(strong, clause, new RegExp(String.raw`(?:(?:신메뉴|메뉴|이름|신상)(?:은|는|이|가)|나온|출시한|출시된|개발한)\s+(.+?)${copula}(?:\s|$)`))
    read(strong, clause, /^(.+?)\s*(?:가격(?:은|이)?\s*)?(?:(?:한|\d+)\s*(?:잔|개|그릇|판|접시|조각|마리)에?\s*)?₩/)
    read(strong, clause, /₩\s*짜리\s+(.+?)(?:\s+(?:포스터|홍보|광고)|$)/)
    read(strong, clause, /(?:가게|카페|매장|식당)에\s+(.+?)\s+신메뉴/)
    read(sold, clause, /^(.+?)\s*(?:판매|팔고|팔아|팝니다)/)
    read(wanted, clause, /^(.+?)\s*(?:포스터|포스텨|홍보|광고|전단|알리|소개)/)
  }
  const names = [strong, sold, wanted].find((list) => list.length) ?? []
  const longest = names.toSorted((a, b) => b.length - a.length)[0] ?? ""
  return names.every((name) => longest.endsWith(name)) ? longest : ""
}

// "원래 A원인데 … B원"의 사이에 와도 뜻이 바뀌지 않는 말. 다른 메뉴 이름이 있으면 한 상품으로 묶지 않는다.
const between = /^(?:이지만|지만|이었지만|였지만|인데요?|이었는데요?|였는데요?)(?=[\s,])/
const filler = /(?:^|\s)(?:할인(?:\s*(?:이벤트|행사|가격|가))?(?:로|으로|중이라|하고|받아)?|(?:이벤트|행사)(?:\s*가격|가)?(?:로|으로|중이라|기간이라|때문에)?|세일(?:해서|로)?|특가로?|현재는?|지금은?|이제는?|오늘은?|이번에|이번엔|요즘은?|저희가|단돈|딱|특별히|행사로|이벤트로|할인해서|할인하여|할인된|가격으로|으로|로|만)(?=\s|$)/g
function originalPrice(memo, prices, conditions) {
  if (prices.length !== 2) return null
  const [first, second] = prices
  const regular = memo.slice(0, first.index).match(/원래(?:는|\s*가격(?:은|이)?)?\s*$/)
  let middle = memo.slice(first.index + first[0].length, second.index)
  // "원래"가 없으면 할인이나 행사를 분명히 말한 경우에만 정가와 행사가로 읽는다.
  if (!between.test(middle) || (!regular && !/할인|이벤트|행사|특가|세일/.test(middle))) return null
  middle = middle.replace(between, " ")
  for (const condition of conditions) middle = middle.replace(condition, " ")
  while (filler.test(middle)) middle = middle.replace(filler, " ")
  if (middle.replace(/[\s,]/g, "")) return null
  const won = (price) => Number(amount(price[0]).replace(/[,원]/g, ""))
  return won(second) < won(first) ? { index: regular?.index ?? first.index } : null
}

// checked: 이미 확인을 마친 표시 문구라서 메모와 다시 견주지 않는다.
function readMemo(memo, written = "", checked = false) {
  const read = readNotes(memo.replace(photoTalk, "$1메뉴는 "))
  memo = read.text
  const forbidden = Array.from(memo.matchAll(exclude), (m) => m[1])
  const hide = forbidden.includes("가격") || /상품명만/.test(memo)
  // 혜택·전화번호 같은 안내를 먼저 가리고 나머지에서 날짜와 행사 조건을 찾아, 적은 순서대로 둔다.
  const masked = read.notes.reduce((text, note) => text.replaceAll(note, "|".repeat(note.length)), memo)
  const conditions = [...new Set([
    ...read.notes.map((note) => [memo.indexOf(note), note]),
    ...Array.from(masked.matchAll(conditionsPattern), (m) => [m.index, m[0]]),
  ].sort((a, b) => a[0] - b[0]).map(([, text]) => text))]
  const launch = /신메뉴/.test(memo) && !forbidden.includes("신메뉴")
  const required = [
    ...(launch ? ["신메뉴"] : []),
    ...conditions,
    ...Array.from(
      memo.matchAll(
        /[“"‘']([^“”"‘’'\n]+)[”"’'](?:도|을|를)?\s*(?:꼭|필수|넣)/g,
      ),
      (m) => m[1],
    ),
  ]
  const amounts = [...masked.matchAll(money)]
  const prices = amounts.filter(
    (m) => !/^\s*할인(?!해|가)/.test(memo.slice(m.index + m[0].length)),
  )
  const products = []
  let cursor = 0
  const cleanTitle = (text) => {
    let source = text.replace(exclude, "").replace(/^.*?말고\s*/, "")
    for (const condition of conditions) source = source.replace(condition, " ")
    if (source.includes("신메뉴") && !source.startsWith("신메뉴"))
      source = source.replace(/(?:(?<![볶말절])이|가)?\s*신메뉴.*$/, "")
    return name(
      source.replace(/^.*?보여줘[. ]*/, "").replace(/[“"‘’”'].*$/, "").replace(/\s+/g, " "),
    )
  }
  // 인사말이나 문장이 섞인 글은 메뉴 이름을 가리키는 말이 분명할 때만 읽는다.
  const titleOf = (text, whole = text) => {
    // "우리 가게 라떼 포스터 부탁해요"처럼 앞뒤에 붙는 짧은 말은 문장으로 보지 않는다.
    let plain = text.replace(/^\s*(?:우리|저희) (?:가게|카페|매장)(?:에|에서)? /, "")
      .replace(/\s*(?:포스터|포스텨|홍보|광고|전단)[\s\S]*$/, "")
    for (const condition of conditions) plain = plain.replace(condition, " ")
    const title = cleanTitle(text.replace(/(?:은|는)\s+$/, ""))
    // "딸기를 듬뿍 넣은 케이크 7000원"에서 재료를 이름으로 읽지 않는다.
    const described = prices.length > 0 && /[가-힣][을를]\s+\S/.test(plain)
    const found = title && !described && !sentence.test(plain.replace(exclude, "").trim()) && !notName.test(title)
      ? title
      : spokenTitle(whole.replace(exclude, ""), conditions)
    return fragment.test(found) ? "" : found
  }
  for (const price of prices) {
    const prefix = memo.slice(cursor, price.index).replace(/^[,\s·/]+/, "")
      .replace(cursor ? /^(?:이고요?|이구요?|이며|이에요|입니다|이야)(?=[,.\s])[,.\s]*/ : "", "")
    products.push({
      title: titleOf(prefix, prices.length > 1 ? prefix + " " + price[0] : memo),
      price: hide ? "" : amount(price[0]),
    })
    cursor = price.index + price[0].length
  }
  if (!prices.length) products.push({ title: titleOf(memo), price: "" })
  const explicit = written
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean)
  // 같은 메뉴에 두 가격이 명시된 경우에만 정상가와 할인가로 묶는다.
  // 금액 두 개만 있거나 '할인해서' 같은 모호한 연결은 기존대로 보완 요청한다.
  const was = originalPrice(memo, prices, conditions)
  const regular = was ? Object.assign(["", "정가"], was)
    : prices.length === 2 && memo.slice(0, prices[0].index).match(/(정상가|정가)\s*[:：]?\s*$/)
  const sale = was ? ["", "행사가"] : regular && memo.slice(prices[0].index + prices[0][0].length, prices[1].index)
    .match(/^[,\s→-]*(할인가|행사가|판매가)\s*[:：]?\s*$/)
  if (sale) {
    const first = products[0].price
    const second = products[1].price
    if (!explicit.length && !hide && Number(first.replace(/[,원]/g, "")) <= Number(second.replace(/[,원]/g, "")))
      return { error: clarify }
    const before = memo.slice(0, regular.index)
    products[0].title = titleOf(before, before + " " + prices[0][0])
    products[0].regularPrice = first
    products[0].price = second
    products.pop()
  }
  const title = products[0].title
  // 함께 나오는 구성품을 말했는데 이름과 수량을 확실히 읽지 못하면, 빠뜨린 채 만들지 않고 되묻는다.
  const named = products.some((p) => /세트/.test(p.title))
  const setItem = explicit.length || named ? "" : readSetItem(memo, conditions, title)
  if (!explicit.length && !setItem && !forbidden.includes("세트") &&
      (named ? products.some((p) => /(?:함께|같이)\s/.test(p.title)) : setTalk.test(memo)))
    return { error: clarify }
  // 메뉴 이름을 확신할 수 없으면 추측하지 않고 되묻는다.
  if (!explicit.length && products.some((p) => !p.title)) return { error: clarify }
  const unparsed = (was ? masked.replace(/(?<!\d\s*[%원]\s*)할인[가-힣]*/g, "") : masked)
    .replace(conditionsPattern, "").replace(money, "")
  // 명확한 이름이 없는 행사, 가격의 대상이 모호한 요청은 예약 전에 되묻는다.
  if (
    !explicit.length &&
    (!memo.trim() ||
      amounts.some((m) => {
        const won = amount(m[0])
        return !won || !Number.isSafeInteger(Number(won.replace(/[,원]/g, ""))) ||
          (m[0].includes(",") && !/^\d{1,3}(?:,\d{3})+\s*원$/.test(m[0])) ||
          /\d\.$/.test(memo.slice(0, m.index))
      }) ||
      /(?:^|\s)-\d+(?:\.\d+)?\s*[만천]?\s*원/.test(memo) ||
      [...memo.matchAll(/(\d+(?:\.\d+)?)\s*%/g)].some(m => Number(m[1]) > 100))
  )
    return { error: clarify }
  if (
    !explicit.length &&
    ((prices.length === 1 && /(?:랑|와|과|및)\s+\S+/.test(title) && !/세트|묶음|콤보|모둠/.test(title)) ||
      /^(?:\d[\d,]*\s*원|포장 주문 시|오늘만|이번 주말|할인|신메뉴|포스터|광고|홍보)\s*$/.test(
        memo,
      ))
  )
    return { error: clarify }
  if (
    !explicit.length &&
    ((!title && !/[가-힣A-Za-z]/.test(unparsed)) ||
      (products.length > 1 &&
      products.some(
        (p) => !p.title || /\s*(?:할인해서|및|랑 |와 |과 )/.test(p.title),
      )) ||
      /할인|증정|무료|공짜|%|기간|한정/.test(sale ? unparsed.replace(sale[1], "") : unparsed.replace(exclude, "")) ||
      (!title && (sale || /할인|증정|%|기간|한정/.test(memo))) ||
      (/^(?:포스터|홍보|만들어|광고 만들어)/.test(memo) && !title))
  )
    return { error: clarify }
  const missing = explicit.length && !checked && required.find((item) => !written.includes(item))
  if (missing)
    return { error: `홍보할 내용에 적은 ‘${missing.slice(0, 40)}’도 ‘포스터에 꼭 넣을 문구’에 한 줄씩 적어 주세요. 넣지 않으려면 홍보할 내용에서 빼 주세요.` }
  if (
    !checked && explicit.some(
      (line) =>
        forbidden.some((word) => line.includes(word)) ||
        (hide && (line.match(money) || line.includes("₩"))),
    )
  )
    return { error: "직접 쓴 문구와 빼 달라고 한 내용을 확인해 주세요." }
  if (
    !explicit.length &&
    products.some((product) =>
      forbidden.some((word) => product.title.includes(word)),
    )
  )
    return { error: clarify }
  if (
    !explicit.length &&
    products.some((p) => p.title && /\d[\d,]*\s*원/.test(p.title))
  )
    return { error: clarify }
  const lines = explicit.length
    ? explicit
    : !title
      ? []
      : [
          ...(sale && !hide ? [title, regular[1] + " " + products[0].regularPrice, sale[1] + " " + products[0].price]
            : products.flatMap((p) => [p.title, p.price].filter(Boolean))),
          ...required,
          ...(setItem ? [setItem] : []),
        ]
  return {
    products,
    conditions,
    required,
    forbidden,
    ...(setItem && { setItem }),
    lines,
    hide,
    purpose: conditions.length ? "행사" : launch ? "신메뉴" : "상품 홍보",
    ingredients: clientIngredients(memo.replace(exclude, "")),
    preferences:
      memo.match(
        /(?:힙|강렬|빈티지|고급|시원|따뜻|미니멀|귀여|레트로|이탈리아)\S*/g,
      ) ?? [],
    creative: [
      "photography",
      "lettering",
      "composition",
      "palette",
      "graphics",
    ],
  }
}

// ---- 홍보할 내용과 '포스터에 꼭 넣을 문구'를 합치기 ----
const split = (text) => text.split("\n").map((s) => s.trim()).filter(Boolean)
// 띄어쓰기나 문장부호만 다른 같은 문구를 한 번만 넣기 위한 비교용 글
const key = (line) => {
  const { text, notes } = readNotes(line)
  return (notes.length === 1 && text === notes[0] ? text : line).replace(money, (m) => amount(m)).replace(/[\s,.!~·:：]/g, "")
}
const priced = (line) => !readNotes(line).notes.length &&
  [...line.matchAll(money)].some((m) => !/^\s*할인(?!해|가)/.test(line.slice(m.index + m[0].length)))
/** 문구에서 가격, 행사 조건, 안내를 뺀 나머지가 상품명처럼 보이는지 */
function names(line) {
  const { text, notes } = readNotes(line)
  const rest = notes.reduce((left, note) => left.replace(note, " "), text).replace(money, " ").replace(conditionsPattern, " ")
    .replace(/정상가|정가|할인가|행사가|판매가|가격|신메뉴|출시|할인|이벤트|행사|[:：]/g, " ").replace(/\s+/g, " ").trim()
  return /[가-힣A-Za-z]{2}/.test(rest) && !sentence.test(rest) && !notName.test(rest)
}

/** 부탁하는 말은 인쇄할 문구만 골라내고, 골라낼 수 없으면 되묻는다. */
function printable(written) {
  const lines = []
  for (const line of split(written)) {
    if (!isAsking(line)) { lines.push(line); continue }
    for (const part of line.split(/(?<=[.!?~])\s+/)) {
      const found = isAsking(part) ? printedPart(part) : [part.replace(/\.$/, "")]
      if (!found.length) return { error: onlyText }
      lines.push(...found)
    }
  }
  return { lines }
}

function merge(memo, extra) {
  const own = readMemo(memo)
  if (own.error) {
    // 홍보할 내용에 메뉴 이름이 없어도 문구 칸에 이름을 적었으면 그대로 쓴다. 가격이 있으면 어느 메뉴의 가격인지 되묻는다.
    return !readNotes(memo).text.match(money) && names(extra[0]) ? readMemo(memo, extra.join("\n")) : own
  }
  if (extra.some((line) => own.forbidden.some((word) => line.includes(word)) || (own.hide && priced(line))))
    return { error: "직접 쓴 문구와 빼 달라고 한 내용을 확인해 주세요." }
  let lines = [...own.lines]
  for (const line of extra) {
    const same = lines.findIndex((item) => key(item) === key(line))
    if (same >= 0) continue
    // 홍보할 내용과 다른 가격을 적었으면 고르지 않고 되묻는다.
    if (priced(line)) {
      if (own.lines.some(priced)) return { error: clarify }
      lines.splice(1, 0, line)
      continue
    }
    // "소금빵"보다 자세한 "버터 소금빵"을 적었으면 자세한 이름을 쓴다.
    if (line.endsWith(" " + lines[0]) && names(line)) { lines[0] = line; continue }
    // 이미 읽은 조건을 품은 문구면 그 문구 하나만 남긴다.
    lines = [...lines.filter((item, i) => i === 0 || priced(item) || !key(line).includes(key(item))), line]
  }
  return { ...own, lines }
}

/** 홍보할 내용(memo)과 직접 적은 문구(written)에서 포스터에 인쇄할 문구를 정한다. checked: 이미 정한 문구를 다시 읽을 때 */
export function interpret(memo, written = "", { checked = false } = {}) {
  if (checked) return readMemo(memo, written, true)
  const asked = printable(written)
  if (asked.error) return asked
  const extra = asked.lines
  // 홍보할 내용 안에서 "~라는 문구도 넣어줘"라고 했으면 같은 기준으로 골라내고, 모르면 빠뜨리지 않고 되묻는다.
  if (!(extra.some(priced) && extra.some(names)))
    for (const part of askedInMemo(memo)) {
      const found = printedPart(part)
      if (!found.length) return { error: onlyText }
      extra.push(...found)
    }
  const brief = !extra.length ? readMemo(memo)
    : extra.some(priced) && extra.some(names) ? readMemo(memo, extra.join("\n")) : merge(memo, extra)
  if (brief.error !== undefined) return brief
  // 부탁하는 문장은 어떤 경우에도 인쇄하지 않는다.
  if (brief.lines.some(isAsking)) return { error: extra.length ? onlyText : clarify }
  if (brief.lines.join("").length > 500) return { error: "포스터에 넣을 글이 너무 많아요. 꼭 필요한 문구만 한 줄씩 적어 주세요." }
  return brief
}

const kindOf = (line) =>
  /^(?:정상가|정가)/.test(line) ? "regularPrice" : /^(?:할인가|행사가|판매가)/.test(line) ? "salePrice"
    : priced(line) ? "price" : /\d{3,4}[- ]?\d{4}$/.test(line) ? "phone"
      : /영업|운영\s*시간|휴무/.test(line) ? "hours" : /제공|증정|무료|할인|특가|\d\s*\+\s*\d/.test(line) ? "event"
        : /까지|부터|\d\s*[월일시]|요일|평일|주말|오늘|이번|한정/.test(line) ? "period" : "condition"
/**
 * AI가 틀리거나 빠뜨린 항목을 채울 때 쓰는 규칙 결과. brief는 interpret(memo)의 결과이며,
 * 상품을 못 읽어 error여도 전화번호·기간·혜택처럼 따로 읽을 수 있는 것은 돌려준다.
 */
export function findRules(memo, brief) {
  const checked = readMemo(memo, "-", true)
  const read = brief.error === undefined
  const items = [...new Set(read ? brief.required.concat(brief.lines) : checked.required)]
    .filter((line) => line && !(read && brief.products.some((product) => product.title === line)) && !isAsking(line))
    .map((text) => ({ kind: kindOf(text), text }))
  const plain = memo.replace(photoTalk, "")
  const prices = [...plain.matchAll(money)]
    .filter((m) => !/^\s*(?:할인(?!해|가)|이상|이하|상당)/.test(plain.slice(m.index + m[0].length)) &&
      // 상품 가격이 아닌 금액
      !/(?:배달|배송|재료|주차)[비료][가-힣]*\s*$|(?:예약금|보증금|시급|월급|월세|매출)[가-힣]*\s*$/.test(plain.slice(0, m.index)))
    .map((m) => Number(amount(m[0]).replace(/[,원]/g, ""))).filter((won) => won > 0)
  return {
    items,
    forbidden: checked.forbidden.filter((word) => word.length > 1),
    ingredients: checked.ingredients,
    hidePrice: checked.hide,
    // 같은 금액을 두 번 적은 것은 하나로 센다.
    prices: [...new Set(prices)],
    products: !read ? [] : brief.products.map(({ title, price, regularPrice }) => ({
      title,
      prices: [regularPrice && { kind: "regularPrice", text: regularPrice }, price && { kind: regularPrice ? "salePrice" : "price", text: price }].filter(Boolean),
    })),
  }
}
