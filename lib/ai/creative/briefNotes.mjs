// 사장님이 적은 혜택, 휴무, 영업시간, 전화번호, 예약 안내를 짧은 인쇄 문구로 읽고, 부탁하는 말을 가려낸다. 외부 호출은 없다.
const number = "(?:\\d+|한|두|세|네|다섯)"
const unit = "(?:캔|잔|개|병|조각|컵|장|회|접시|인분|봉지|그릇|줄|알|팩|세트)"
const review = "(?:(?:네이버|카카오맵?|구글|인스타(?:그램)?|배민|블로그)\\s*)?(?:(?:영수증|방문자|포토|블로그|매장)\\s*)?(?:리뷰|후기|인증샷|팔로우)(?:\\s*이벤트)?"
const doing = "(?:을|를)?\\s*(?:이벤트로(?=\\s)|(?:참여|작성|인증)?\\s*(?:하면|하시면|해\\s*주시면|쓰면|쓰시면|써\\s*주시면|남기면|남기시면|남겨\\s*주시면|올리면|올려\\s*주시면|시(?=\\s)))"
const buying = "(?:(?:[\\d,]+\\s*(?:만\\s*|천\\s*)?원\\s*이상|(?:\\d+|한|두|세|네|다섯)\\s*(?:개|잔|판|마리|인분|그릇|세트)(?:\\s*이상)?)\\s*(?:을|를)?\\s*)?(?:포장|배달|방문|테이크아웃)?\\s*(?:구매|주문|방문)\\s*(?:하면|하시면|시(?=\\s))"
const first = "첫\\s*(?:방문|주문|구매)\\s*(?:하면|하시면|시(?=\\s)|고객|손님)"
const when = `(?:${review}${doing}|${first}|${buying})`
const item = "[가-힣]{1,7}(?:\\s[가-힣]{2,7})?"
const free = "(?:무료|공짜|서비스)"
const give = "(?:제공|증정|드려|드립|드리|줘요|줍니다|준다|주는(?=\\s*(?:이벤트|행사))|나가요|나갑니다)[가-힣]*(?:\\s*(?:있어요|있습니다|드려요|드립니다))?"
// 세트 구성 안내("3조각과 함께 나오는 세트")는 혜택이 아니다.
const gift = new RegExp(
  `(?:(${when})\\s*)?(?:(${free})\\s*)?(${item}?)??\\s*(${number}\\s*${unit})?(?:을|를|은|는|이|가|도)?\\s*(?:(${free})(?:로|입니다|예요|에요|이에요)?(?:\\s*${give})?|(${give}))(?![가-힣]*\\s*세트)`, "g")
const freeThing = /무료\s*(배달|주차|와이파이|리필|시식|상담|체험|포장)(?:도)?(?:\s*(?:가능|제공|해)[가-힣]*)?/g
const clock = String.raw`(?:(?:오전|오후|아침|저녁|낮|밤)\s*)?\d{1,2}(?:\s*시(?:\s*\d{1,2}\s*분|\s*반)?|:\d{2})`
const hours = new RegExp(String.raw`(영업\s*시간|운영\s*시간)(?:은|는|이)?\s*[:：]?\s*((?:(?:평일|주말|매일)\s*)?${clock}\s*(?:부터|에서|[~～–-])\s*${clock}(?:까지)?)(?:\s*(?:이에요|예요|입니다|이고요?|이며|영업[가-힣]*|해요|합니다))?`, "g")
const closed = /((?:매주\s*|매월\s*|둘째\s*|넷째\s*)*[월화수목금토일]요일|(?:매주\s*)?(?:주말|평일)|(?:\d{4}년\s*)?\d{1,2}월\s*\d{1,2}일)(?:은|는|에는?|마다)?\s*(?:쉬어요|쉽니다|쉰다|쉬는\s*날[가-힣]*|(?:정기\s*)?휴무[가-힣]*|휴업[가-힣]*)/g
const phone = /((?:(?:전화|예약|주문|문의|배달|연락)\s*)*(?:전화|번호|문의|예약|주문|배달|연락처)?)(?:\s*주세요)?(?:은|는)?\s*[:：]?\s*(?<!\d)(0\d{1,3}[- ]?\d{3,4}[- ]?\d{4}|1[5-9]\d{2}-?\d{4})(?!\d)(?:\s*(?:이에요|예요|입니다|번|로\s*(?:주세요|연락[가-힣\s]*)))?/g
const booking = /((?:(?:하루|이틀|사흘|\d+\s*일|\d+\s*시간)\s*전(?:까지)?\s*)?(?:단체\s*|사전\s*|전화\s*)?(?:예약|주문))(?:도|을|를)?\s*(받아요|받습니다|받고 있어요|받는다|환영|필수)(?:이에요|예요|입니다|해요)?/g
const takeout = /(테이크아웃|포장|배달|매장 식사)\s*만\s*(?:해당|가능|적용|할인|되|돼|됩)[가-힣]*/g

const allDay = /24\s*시간\s*(영업|운영)[가-힣]*/g
const possible = /(포장|배달|테이크아웃|주차)(?:도|은|이|가)?\s*(?:돼요|됩니다|되어요|돼)(?![가-힣])/g
// "포장하면 2000원 할인"에서 조건을 떼면 누구나 할인받는 것처럼 보인다.
const cut = new RegExp(`(${when}|(?:포장|배달|방문|현금\\s*결제)\\s*(?:하면|하시면))\\s*((?:[\\d,]+\\s*(?:만\\s*|천\\s*)?원|\\d+\\s*%)\\s*할인)(?!가)[가-힣]*`, "g")
// 뒤에 오는 부정: "증정은 없어요"
const denied = /^[가-힣]*\s*(?:없|안\s|안[돼됩]|아니|아닌|못|빼)/
const squeeze = (text) => text.replace(/\s+/g, " ").trim()
const trigger = (text) => squeeze(text
  .replace(/\s*이벤트(?=\s*(?:을|를)?\s*(?:참여|이벤트로|하|시|로))/, "").replace(/(?:이벤트)?로\s*$/, " 시").replace(new RegExp(doing + "\\s*$"), " 시").replace(/\s*(?:하면|하시면)\s*$/, " 시").replace(/\s*(?:고객|손님)$/, " 시"))
// 혜택 이름으로 보기 어려운 말
const vague = /(?:^|\s)(?:많이|정성껏|저희|우리|직접|매일|항상|맛있게|따뜻하게|저렴하게|특별히|모두|전부|최고|좋은|이번|오늘|지금|새로|가격|서비스|혜택|이벤트|할인|함께|같이|세트|메뉴)(?=\s|$)|(?:에|에서|으로|하게|해서|하고|인데|이고|지만)(?=\s|$)|(?:이벤트|행사)로(?=\s|$)|(?:요|니다)(?=\s|$)|(?:^|\s)(?:시|개|잔|원|이상)(?=\s|$)/

/**
 * 안내를 찾아 원문 자리에 짧은 문구를 넣는다. text: 바뀐 글, notes: 찾은 문구
 * 확실하지 않은 혜택은 바꾸지 않고 둔다. 남은 "증정", "무료"는 brief.mjs가 되묻는다.
 */
export function readNotes(source) {
  const notes = []
  const keep = (note) => { notes.push(squeeze(note)); return " " + squeeze(note) + " " }
  let text = source
    .replace(hours, (_, label, range) => keep(label.replace(/\s/g, "") + " " + range))
    .replace(phone, (_, label, digits) => keep((squeeze(label) || "문의") + " " + digits))
    .replace(closed, (_, day) => keep(day + " 휴무"))
    .replace(cut, (raw, on, off) => (/\s시$/.test(on) ? raw : keep(trigger(on) + " " + off)))
    .replace(allDay, (_, what) => keep("24시간 " + what))
    .replace(possible, (_, what) => keep(what + " 가능"))
    .replace(takeout, (_, way) => keep(way + "만"))
    .replace(booking, (_, what, how) => keep(what + " " + ({ 받는다: "받아요", "받고 있어요": "받아요" }[how] ?? how)))
  // 금액 뒤에서 새 토막을 시작해 상품명과 혜택을 섞지 않는다.
  text = text.split(/([.!?\n,]\s*|(?<=\d\s*[만천]?\s*원)(?!\s*이상)(?:이에요|예요|입니다|이고요?|인데요?|에)?\s+)/).map((clause, i) => {
    if (i % 2 || /함께|같이|세트\S*\s*(?:구성|나)/.test(clause)) return clause
    return clause.replace(gift, (raw, on, before, name, amount, after, verb, index, whole) => {
      if (denied.test(whole.slice(index + raw.length)) || denied.test(raw.match(/(?:무료|증정|제공)(.*)$/)?.[1] ?? "")) return raw
      // 조건의 앞부분을 다 읽지 못했으면 잘린 조건을 인쇄하지 않는다.
      if (on && /(?:이상|이하|넘게|\d\s*[가-힣]{0,2})\s*$/.test(whole.slice(0, index))) return raw
      // "카페예요 공기밥 무료"처럼 앞 문장이 붙어 왔으면 뒤의 이름만 쓴다.
      const lead = name?.match(/^\s*[가-힣]*(?:요|니다|이고|인데)\s+(?=[가-힣])/)?.[0] ?? ""
      const thing = squeeze((name ?? "").slice(lead.length)).replace(/(?<=[가-힣]{2})[은는도을를]$/, "")
      const giving = before || after ? "무료" : /^(?:제공|주는)/.test(verb) ? "제공" : "증정"
      // 수량이나 조건 없이 "드려요"만 있으면 혜택인지 알 수 없다.
      if ((!thing && !(on && amount)) || vague.test(thing) || (!amount && giving !== "무료" && !on && !/^증정/.test(verb))) return raw
      if (lead && on) return raw
      return lead + keep([on && trigger(on), thing, amount && squeeze(amount), giving].filter(Boolean).join(" "))
    }).replace(freeThing, (raw, what, index, whole) =>
      denied.test(whole.slice(index + raw.length)) ? raw : keep(what + " 무료"))
  }).join("")
  return { text: squeeze(text), notes: [...new Set(notes)] }
}

// ---- 부탁하는 말 ----
const verb = "(?:만들어|넣어|적어|써|표시해|추가해|기재해|표기해|강조해|꾸며|그려|디자인해)"
const please = new RegExp(`${verb}\\s*(?:줘|주세요|주십|주셨|주실|주라|줄래|달라|드려요?$|서(?:\\s|$))|(?:넣|적|만들)(?:고\\s*싶|었으면|을래|어야)|들어가(?:게|면\\s*좋|야)|들어갔으면|(?:포스터|안내문|전단지?|광고)(?:로|를|을)?\\s*(?:만들|제작|부탁)|(?:넣|적|만들|제작)[가-힣]*\\s*부탁`)
const place = /^(?:그리고\s+)?(?:포스터\s*(?:의|에)?\s*)?(?:맨\s*)?(?:하단|상단|아래쪽?|위쪽?|밑|가운데|중앙|왼쪽|오른쪽|구석|한쪽|마지막)(?:에는|에다가|에다|에도|에|으로|은)\s+|^(?:그리고\s+)?포스터에(?:는|도)?\s+/
/** 포스터에 인쇄하면 안 되는 부탁인지 */
export const isAsking = (text) => please.test(text) || place.test(text) || /(?:내용|문구|멘트)(?:도|을|를)\s/.test(text)

const tail = new RegExp(`\\s*(?:(?:꼭|같이|함께|크게|작게|좀|한번|추가로|예쁘게)\\s*)*(?:${verb}\\s*(?:서\\s*(?:${verb}\\s*)?)?(?:줘|주|달라|줄래)?[가-힣]*|넣고\\s*싶[가-힣]*|넣었으면\\s*[가-힣]*|들어가[가-힣]*\\s*[가-힣]*|들어갔으면\\s*[가-힣]*|부탁[가-힣]*)\\s*[.!~]*$`)
const topic = /\s*(?:내용|문구|글자|글씨|글|말|멘트)(?:도|을|를|이|가)?\s*$/
const certain = /(?:가능|불가|휴무|제공|증정|할인|무료|환영|마감|한정|필수|운영|까지|부터)$/
/** 홍보할 내용 안에서 특정 문구를 넣어 달라고 한 문장들 */
export const askedInMemo = (memo) => memo.split(/(?<=[.!?~])\s+|\n/)
  .map((part) => part.split(/원(?:이고요?|인데요?|이에요|이야|에)?[,\s]+/).at(-1).trim())
  .filter((part) => !/빼|말고|없이|제외|지\s*마/.test(part) &&
    new RegExp("(?:내용|문구|멘트)(?:도|을|를)?\\s*(?:(?:꼭|같이|함께|크게|작게|좀)\\s*)*(?:넣|적어|써)|(?:라고|다고)\\s*(?:(?:꼭|크게|작게|좀)\\s*)*(?:넣어|적어|써)").test(part))
/** 부탁 문장에서 인쇄할 문구만 골라낸다. 확실하지 않으면 빈 배열을 돌려준다. */
export function printedPart(asked) {
  const quoted = [...asked.matchAll(/["“”]([^"“”\n]{2,60})["“”]|(?<![가-힣])['‘]([^'‘’\n]{2,60})['’]/g)].map((m) => squeeze(m[1] ?? m[2]))
  if (quoted.length) return quoted.some(isAsking) ? [] : quoted
  let text = asked.trim().replace(place, "").replace(tail, "")
  const said = text.replace(topic, "")
  const verbatim = /(?:라고|라는)$/.test(said)
  if (verbatim) {
    text = said.replace(/(?:라고|라는)$/, "").trim()
    const before = text.at(-2)?.charCodeAt(0) - 0xac00
    if (text.endsWith("이") && before >= 0 && before % 28 > 0) text = text.slice(0, -1)
  } else text = said.replace(/(다)(?:는|고)$/, "$1").replace(/(?<=[가-힣\d])(?:도|을|를)$/, "")
  text = squeeze(text.replace(/^[,\s]+|[,.\s]+$/g, ""))
  if (!text || isAsking(text)) return []
  const { text: rest, notes } = readNotes(text)
  if (notes.length && !notes.reduce((left, note) => left.replace(note, ""), rest).replace(/[\s,.]/g, "")) return notes
  const plain = text.replace(/(가능|불가|환영|필수|할인|마감|운영)(?:하다|한다|합니다|해요|이다)$/, "$1")
  return verbatim || certain.test(plain) ? [plain] : []
}
