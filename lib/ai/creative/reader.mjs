// 사장님이 대화하듯 적은 글에서 AI가 고른 문구(items)를 최소한으로 확인해 인쇄할 줄을 정한다. 외부 호출은 없다.
import { amount, findRules, money } from "./brief.mjs"
import { says } from "./planSafety.mjs"

const kinds = ["product", "price", "regularPrice", "salePrice", "period", "condition", "event", "storeName", "hours", "address", "phone", "sns"]
const isPrice = (kind) => /price$/i.test(kind)
const MAX_LENGTH = 40
const MAX_LINES = 10

export const itemsSchema = {
  type: "array",
  items: {
    type: "object",
    properties: { kind: { type: "string", enum: kinds }, text: { type: "string" } },
    required: ["kind", "text"],
    additionalProperties: false,
  },
}
export const readerRules = [
  "The client memo is one casual Korean message. Also fill items: the exact short Korean lines to print on the poster. items is the only place for Korean text.",
  "Choose only what customers need to know. Leave out greetings, requests to you, mood or style wishes, where the poster will hang, and the owner's own circumstances.",
  "kind meanings: product = menu or service name; price = the only selling price; regularPrice = 기존/원래/평소/정가; salePrice = 할인가/행사가/지금은; period = dates of an offer; condition = eligibility or short notice such as 신메뉴, 포장 가능, 예약 필수; event = a review event, gift or discount; storeName = the shop's proper name; hours = opening hours or closing days; address; phone; sns.",
  "Put each product directly before its own prices. Write amounts like 13,000원. If there is no product, as in a closing-day notice, give one short headline such as 휴무 안내 as product.",
  "Tell the shop name from the menu name. Include storeName when the owner gives a proper name. A description such as 조치원역 앞 작은 카페 is not a name, so omit it.",
  "Condense each event into one notice, for example 네이버 영수증 리뷰 시 음료수 1캔 제공. Keep every condition, date, time and quantity exactly as the owner stated. Each text is at most 40 characters.",
  "Never invent information, discounts, gifts or prices, and omit anything the owner asked to leave out. Only when the owner explicitly asks you to write an advertising line may you add one short line, as kind condition.",
].join("\n")

// ---- 접수할 때: 글에 알릴 내용이 전혀 없는지만 본다 ----
const empty = /^(?:이|그|저|좀|꼭|한|하나|한번|안녕|반가|반갑|수고|감사|고마|부탁|처음|이용|포스터|포스텨|전단|광고|홍보|안내문|사진|그림|이미지|이걸|이거|그냥|아무|알아서|예쁘|예쁜|이쁘|멋지|멋진|멋있|깔끔|세련|귀엽|귀여|감성|감각|산뜻|화려|심플|고급|느낌|분위기|스타일|디자인|색|만들|제작|해줘|해주|주세요|줘|싶|하고|하는|되나|될까|가능|빨리|빠르|잘|크게|저희|우리|제가|가게|매장|이번|새로)/
export const hasSubject = (memo) =>
  (memo.match(/[가-힣A-Za-z]+/g) ?? []).some((word) => word.length > 1 ? !empty.test(word) : /[떡빵꽃회국면밥차술죽옷책]/.test(word))

// ---- 숫자 확인 ----
const native = ["한|하나", "두|둘", "세|셋", "네|넷", "다섯", "여섯", "일곱", "여덟", "아홉", "열", "열한|열하나", "열두|열둘"]
const counted = "(?=\\s*(?:시|캔|잔|개|병|조각|컵|장|회|번|접시|인분|봉지|그릇|줄|알|팩|세트|마리|판|명|분|살|가지|$|[을를도씩은,.\\s]))"
const phonePattern = /(?<!\d)(?:0\d{1,3}[-.\s)]*\d{3,4}[-.\s]*\d{4}|1[5-9]\d{2}[-.\s]*\d{4})(?!\d)/g
const phones = (text) => (text.match(phonePattern) ?? []).map((phone) => phone.replace(/\D/g, ""))
const won = (text) => Number(amount(text).replace(/[,원]/g, ""))
/** 글에 있는 금액. 13000원, 13,000원, 1만3천원은 같은 수가 된다. */
function amounts(text) {
  const found = [...text.matchAll(money)].map((m) => won(m[0]))
  // "1만3천에 팔아요"처럼 '원'이 없는 금액
  for (const m of text.replace(money, " ").matchAll(/\d+\s*만(?:\s*\d+\s*천)?|\d+\s*천(?!\s*[안원])/g)) found.push(won(m[0]))
  return found.filter((value) => value > 0)
}
function numbers(text) {
  const rest = text.replace(phonePattern, " ")
  const found = new Set(amounts(rest))
  const plain = rest.replace(money, " ").replace(/(\d):00(?!\d)/g, "$1시 ")
  for (const [digits] of plain.matchAll(/\d[\d,]*/g)) found.add(Number(digits.replaceAll(",", "")))
  native.forEach((words, i) => {
    if (new RegExp(`(?<![가-힣])(?:${words})${counted}`).test(plain)) found.add(i + 1)
  })
  if (/시\s*반/.test(plain)) found.add(30)
  return found
}
/** 메모에 적힌 수. "오후 9시"와 "21:00"은 같은 시각으로 본다. */
function memoNumbers(memo) {
  const found = numbers(memo)
  for (const m of memo.matchAll(/(오후|저녁|밤|낮)?\s*(\d{1,2})\s*(?:시|:)/g)) {
    const hour = Number(m[2])
    if (m[1] && hour < 12) found.add(hour + 12)
    if (hour > 12) found.add(hour - 12)
  }
  return found
}

// ---- 항목 확인 ----
const compact = (text) => text.replace(/[^가-힣A-Za-z0-9]/g, "").toLowerCase()
const asking = /(?:만들어|넣어|적어|써|해)\s*(?:줘|주세요|달라)/
const notice = /^(?:안내|공지|모집|오픈|이벤트|행사|휴무|영업|예약|할인|신메뉴|출시|메뉴|및|시|임시|정기)$/
const wantsSlogan = /(?:광고|홍보)\s*(?:문구|글|카피|멘트)|카피|슬로건|캐치프레이즈|멘트|한\s*줄\s*(?:문구|소개)/
const free = "무료|증정|공짜|서비스|드려|드립|드리|제공|주는|줘요|줍니다|준다|주고"

function checker(memo, forbidden) {
  const source = compact(memo)
  const known = memoNumbers(memo)
  const knownPhones = phones(memo)
  const grounded = (text) => {
    const words = text.split(/[^가-힣A-Za-z0-9]+/).filter(Boolean)
    return words.length > 0 && words.every((word) => source.includes(word.toLowerCase()) || notice.test(word))
  }
  const related = (text) => {
    const letters = compact(text)
    return [...letters].some((_, i) => i + 2 <= letters.length && source.includes(letters.slice(i, i + 2)))
  }
  return ({ kind, text }) => {
    if (!text || text.length > MAX_LENGTH || asking.test(text)) return false
    if (kind !== "product" && forbidden.some((word) => text.includes(word))) return false
    // 가격, 날짜, 시간, 수량, 주소의 숫자는 사장님 글에 있어야 한다.
    if (![...numbers(text)].every((value) => known.has(value))) return false
    if (!phones(text).every((phone) => knownPhones.includes(phone))) return false
    for (const [, rate] of text.matchAll(/(\d+(?:\.\d+)?)\s*(?:%|퍼센트|프로)/g))
      if (!new RegExp(`(?<![\\d.])${rate.replace(".", "\\.")}\\s*(?:%|퍼센트|프로)`).test(memo)) return false
    if (/\d\s*\+\s*\d/.test(text) && !/\d\s*\+\s*\d|원\s*플러스\s*원/.test(memo)) return false
    if (isPrice(kind)) return amounts(text).length === 1 || /^\D*\d[\d,]*\D*$/.test(text)
    // 적지 않은 할인과 증정
    if (/할인|세일|특가/.test(text) && !says(memo, "할인|세일|특가|행사가|깎아|깎아")) return false
    if (/무료|증정|공짜|제공/.test(text) && !says(memo, free)) return false
    if (kind === "phone") return phones(text).length > 0
    if (kind === "product") return grounded(text)
    if (kind === "storeName")
      return grounded(text) && !/(?:^|\s)(?:작은|우리|저희|동네|앞|근처)(?=\s)/.test(text)
    if (kind === "sns")
      return (text.match(/[A-Za-z0-9._]{2,}/g) ?? []).every((id) =>
        memo.toLowerCase().includes(id.toLowerCase()) || /^(?:instagram|kakao|kakaotalk|naver|blog|sns)$/i.test(id))
    if (kind === "event" || kind === "condition") return related(text) || (kind === "condition" && wantsSlogan.test(memo))
    return true
  }
}

const tidy = (text) => text.normalize("NFC").replace(/[\r\n]+/g, " ").replace(/^[\s"'“”‘’·-]+|[\s"'“”‘’.]+$/g, "").replace(/\s+/g, " ")
const valueOf = (text) => amounts(text)[0] ?? Number(text.replace(/\D/g, ""))
const show = (value) => value.toLocaleString("ko-KR") + "원"

/** 상품마다 자기 가격을 묶는다. 상품을 먼저 모두 적고 가격을 뒤에 적었으면 순서대로 나눈다. */
function group(items) {
  const groups = []
  for (const item of items) {
    if (item.kind === "product") groups.push({ title: item, prices: [] })
    else if (isPrice(item.kind)) (groups.at(-1) ?? groups[groups.push({ title: null, prices: [] }) - 1]).prices.push(item)
  }
  const last = groups.at(-1)
  if (groups.length > 1 && last.prices.length === groups.length && groups.slice(0, -1).every((g) => !g.prices.length))
    last.prices.splice(0).forEach((price, i) => groups[i].prices.push(price))
  // 상품명보다 가격을 먼저 적은 경우
  if (groups.length === 2 && !groups[0].title && !groups[1].prices.length) return [{ title: groups[1].title, prices: groups[0].prices }]
  return groups.filter((g) => g.title)
}

function priceLines({ title, prices }, memo) {
  const pick = (kind) => prices.find((price) => price.kind === kind)
  const sale = pick("salePrice") ?? (pick("regularPrice") && pick("price"))
  const regular = pick("regularPrice") ?? (pick("salePrice") && pick("price"))
  if (regular && sale) {
    const [low, high] = [valueOf(regular.text), valueOf(sale.text)].sort((a, b) => a - b)
    if (low === high) return [show(low)]
    return [(/정상가/.test(memo) ? "정상가 " : "정가 ") + show(high),
      (/행사가/.test(memo) && !/할인가/.test(memo) ? "행사가 " : "할인가 ") + show(low)]
  }
  return [...new Set(prices.map(({ text }) => {
    // "소 10,000원"처럼 크기를 적은 가격은 그대로 두고, 상품명이나 "가격"이 겹치면 금액만 남긴다.
    const label = text.replace(money, " ").replace(/\d[\d,]*/g, " ").replace(title.text, " ")
      .replace(/정상가|정가|할인가|행사가|판매가|가격|원|[:：]/g, " ").trim()
    return label && text.match(money) ? text.replace(money, (m) => show(won(m))) : show(valueOf(text))
  }))]
}

/**
 * AI가 고른 문구를 확인한다. 틀린 항목은 그 항목만 규칙 결과로 바꾸거나 뺀다.
 * lines가 없으면 상품명이나 판매 가격을 확인하지 못한 것이다. replaced에는 바꾼 항목의 종류만 담는다.
 */
export function settleItems(memo, raw, brief) {
  const rules = findRules(memo, brief)
  const given = (Array.isArray(raw) ? raw : [])
    .filter((item) => kinds.includes(item?.kind) && typeof item.text === "string")
    .map(({ kind, text }) => ({ kind, text: tidy(text) })).filter((item) => item.text)
  if (!given.length) return brief.error === undefined ? { brief, lines: brief.lines, replaced: ["items"] } : { replaced: ["items"] }

  const replaced = new Set()
  const ok = checker(memo, rules.forbidden)
  const passed = given.filter((item) => ok(item) || !replaced.add(item.kind))
  const has = (text) => passed.some((item) => compact(item.text) === compact(text))
  for (const kind of [...replaced])
    if (kind !== "product" && !isPrice(kind))
      for (const item of rules.items) if (item.kind === kind && !has(item.text)) passed.push(item)
  // 사장님 글에 있는 전화번호가 빠졌으면 채운다.
  for (const item of rules.items)
    if (item.kind === "phone" && !passed.some((other) => phones(other.text).some((phone) => phones(item.text).includes(phone)))) {
      passed.push(item)
      replaced.add("phone")
    }

  // 상품명이 틀렸어도 자리를 남겨 두어 그 가격이 다른 상품에 붙지 않게 한다.
  const groups = group(given.filter((item) => item.kind === "product" || passed.includes(item)))
  const known = groups.filter((g) => passed.includes(g.title))
  const others = passed.filter((item) => item.kind !== "product" && !isPrice(item.kind))
  const wrongTitle = known.length < groups.length
  if (wrongTitle && groups.length === 1 && rules.products.length === 1) {
    groups[0].title = { kind: "product", text: rules.products[0].title }
  } else if (wrongTitle) return { replaced: [...replaced] }
  if (!groups.length && rules.products.length) {
    groups.push(...rules.products.map(({ title }) => ({ title: { kind: "product", text: title }, prices: [] })))
    replaced.add("product")
  }
  if (!groups.length) {
    // 상품이 없는 안내문은 쉬는 날이나 가게 이름을 제목으로 쓴다.
    const store = others.find((item) => item.kind === "storeName")
    const text = others.some((item) => /휴무|쉽니다|쉬어요/.test(item.text)) ? "휴무 안내" : store?.text
    if (!text) return { replaced: [...replaced] }
    groups.push({ title: { kind: "product", text }, prices: passed.filter((item) => isPrice(item.kind)) })
  }

  if (rules.hidePrice) for (const g of groups) g.prices = []
  else if (rules.prices.length) {
    const fill = (g, prices) => { g.prices = prices; replaced.add("price") }
    for (const g of groups) {
      if (g.prices.length) continue
      const same = rules.products.find((product) => compact(product.title) === compact(g.title.text)) ??
        (groups.length === 1 && rules.products.length === 1 ? rules.products[0] : null)
      if (same?.prices.length) fill(g, same.prices)
      else if (groups.length === 1 && rules.prices.length === 1) fill(g, [{ kind: "price", text: show(rules.prices[0]) }])
    }
    // 상품 하나를 통째로 빠뜨렸으면 규칙이 읽은 상품과 가격을 채운다.
    for (const product of rules.products) {
      const values = groups.flatMap((g) => g.prices.map((price) => valueOf(price.text)))
      if (rules.products.length > 1 && product.prices.length && !groups.some((g) => compact(g.title.text) === compact(product.title)) &&
          !product.prices.some((price) => values.includes(valueOf(price.text)))) {
        groups.push({ title: { kind: "product", text: product.title }, prices: product.prices })
        replaced.add("product")
      }
    }
    // 가격을 적었는데 하나도 확인하지 못했거나, 틀린 가격을 고치지 못했으면 이미지를 만들기 전에 되묻는다.
    const wrong = given.some((item) => isPrice(item.kind) && !passed.includes(item))
    if (groups.every((g) => !g.prices.length) || (wrong && groups.some((g) => !g.prices.length))) return { replaced: [...replaced] }
  }

  const products = groups.map((g) => ({ title: g.title.text, lines: priceLines(g, memo) }))
  const taken = new Set(products.map((product) => compact(product.title)))
  const rest = ["period", "condition", "event", "storeName", "hours", "address", "phone", "sns"]
    .flatMap((kind) => others.filter((item) => item.kind === kind))
    .filter((item) => !taken.has(compact(item.text)) && taken.add(compact(item.text)))
  let top = products.flatMap((product) => [product.title, ...product.lines])
  // 메뉴가 많으면 "김밥 3,500원"처럼 한 줄로 모은다.
  if (products.length > 1 && top.length + rest.length > MAX_LINES)
    top = products.map((product) => [product.title, ...product.lines].join(" "))
  const lines = [...top, ...rest.map((item) => item.text)].slice(0, MAX_LINES)
  const conditions = rest.filter((item) => ["period", "condition", "event", "hours"].includes(item.kind)).map((item) => item.text)
  return {
    lines,
    replaced: [...replaced],
    brief: {
      lines, conditions, required: conditions, forbidden: rules.forbidden, ingredients: rules.ingredients,
      products: products.map((product) => ({
        title: product.title, price: product.lines.at(-1) ?? "",
        ...(product.lines.length > 1 && /^정/.test(product.lines[0]) && { regularPrice: product.lines[0] }),
      })),
    },
  }
}
