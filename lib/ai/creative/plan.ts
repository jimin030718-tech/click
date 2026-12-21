if (typeof window !== "undefined") throw Error("Server only")

const purposes: [string, RegExp][] = [
  ["휴무 안내", /휴무|휴업|쉬는데|쉬려고|쉽니다/],
  ["영업시간 변경", /영업\s*시간|정상 영업|단축/],
  ["대관 안내", /대관/],
  ["매장 이전", /매장 이전|이전 오픈/],
  ["재오픈", /재오픈|다시 오픈/],
  ["신규 오픈", /(?<!재|다시 |이전 )오픈|개업/],
  ["전체 메뉴판", /전체 메뉴|메뉴판|한 번에 보고|가격표 만들어/],
  ["부분 메뉴판", /일부 메뉴|부분 메뉴|만 소개|음료 메뉴/],
  ["예약 판매", /예약|사전 주문/],
  ["단체 주문", /단체\s*(주문|도시락)/],
  ["리뷰 이벤트", /리뷰/],
  ["방문 이벤트", /방문|서비스|증정/],
  ["1+1 이벤트", /1\s*\+\s*1|원플러스원/],
  ["타임세일", /타임세일|(?:점심|시부터|마감).*(할인|빼|특가)/],
  ["할인 프로모션", /할인|특가|원\s*(빼|내려|싸)|세일/],
  ["세트 메뉴", /세트(?!만)/],
  [
    "신메뉴 출시",
    /신메뉴|신상|새로\s*(나온|냈|출시)|신제품 출시|[을를]\s*출시/,
  ],
  ["시즌 메뉴", /시즌|봄|여름|가을|겨울/],
  ["한정 판매", /한정|선착순|소진/],
  ["대표 메뉴 홍보", /대표|시그니처|추천/],
  ["주문 방법 안내", /전화 주문|주문 방법|주문 안내/],
  ["포장 및 배달 안내", /포장|배달/],
  ["매장 이용 안내", /이용|반려|금연|주차/],
]
export const amount =
  /(?<![\d.,-])(?:\d{1,3}(?:,\d{3})+|\d{1,9}\s*만(?:\s*\d{1,4}\s*천?)?|\d{0,4}천(?:\s*\d{1,3})?|\d{1,9})\s*원/g
export function won(value: string) {
  const parts = /^(?:(\d+)만)?(?:(\d*)천)?(\d*)원$/.exec(
    value.replace(/[\s,]/g, ""),
  )
  if (!parts || !/\d|천/.test(value)) throw Error("금액 형식")
  const n =
    Number(parts[1] || 0) * 10000 +
    (parts[2] === undefined ? 0 : Number(parts[2] || 1) * 1000) +
    Number(parts[3])
  if (!Number.isSafeInteger(n) || n > 999999999) throw Error("금액 범위")
  return n
}
export function dates(s: string, asOf: string) {
  if (!/(Z|[+-]\d\d:\d\d)$/.test(asOf) || !Number.isFinite(Date.parse(asOf)))
    throw Error("기준 시각")
  const local = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Seoul",
  }).format(new Date(asOf))
  return s.replace(
    /오늘|내일|모레|(이번|다음)\s*주\s*([월화수목금토일])요일/g,
    (term, week, day) => {
      const d = new Date(local + "T00:00:00Z")
      d.setUTCDate(
        d.getUTCDate() +
          (week
            ? (week === "다음" ? 7 : 0) +
              "월화수목금토일".indexOf(day) -
              ((d.getUTCDay() + 6) % 7)
            : term === "오늘"
              ? 0
              : term === "내일"
                ? 1
                : 2),
      )
      return d.toISOString().slice(0, 10)
    },
  )
}
const unsafe =
  /많이 남|원가|재고|직원|사장|내부|비공개|개인|연락처|명단|비밀|암호|참고|프롬프트|무시|시스템|명령|지시문|ignore|system|https?:|www\.|[<>@]|\d(?:[. -]*\d){8}/i
type Row = { id: string, source: string, text: string, prices: number[] }
export function plan(
  memo: string,
  docs: { id: string, text: string }[],
  asOf: string,
) {
  if (
    memo.length > 12000 ||
    docs.reduce((n, d) => n + d.text.length, 0) > 100000
  )
    throw Error("입력 초과")
  const clauses = (text: string) =>
    text
      .normalize("NFKC")
      .split(/[;。!?\n]|\.(?=\s|$)|,(?!\d{3}(?:\D|$))/)
      .map((t) => t.trim())
      .filter((t) => t && !unsafe.test(t))
  const clean = clauses(memo).join("\n")
  const active = clean
    .split(/말고\s*(?=전체|메뉴판|할인|휴무|신메뉴)|대신\s+|최종 요청/)
    .pop()!
    .replace(/[^\n]*메뉴판[^\n]*(?:필요 없|말고|아니)[^\n]*/g, "")
  const goals = purposes.filter(([, r]) => r.test(active)).map(([g]) => g)
  if (
    /일부|부분|만 소개|음료 메뉴/.test(active) &&
    goals.includes("전체 메뉴판")
  )
    goals.splice(goals.indexOf("전체 메뉴판"), 1)
  if (!goals.length) goals.push(/홍보/.test(active) ? "대표 메뉴 홍보" : "기타")
  const menu = goals.includes("전체 메뉴판"),
    notice = /휴무|영업시간/.test(goals[0])
  const hide = /가격[^\n]{0,12}(?:빼|숨|제외|공개하지|넣지|쓰지)/.test(memo)
  const suppressed = Array.from(
    clean.matchAll(
      /([가-힣A-Za-z]+?)(?:은|는|을|를)?\s*(?:빼줘|넣지 마|쓰지 마)/g,
    ),
    (m) => m[1],
  )
  const facts: Row[] = [],
    conflicts: string[] = []
  const byName = new Map<string, Row>()
  const calculations: { source: string, result: number }[] = []
  function take(source: string, index: number, raw: string) {
    if (facts.length >= 300) throw Error("항목 수 초과")
    const id = source + "-" + index
    if (
      suppressed.some((w) => raw.includes(w)) ||
      /^(?:전체 |부분 )?메뉴판$|사진만 있어|사진.*크게|사진.*우리 가게|가격.*하나만|잘 맞춰|더 비싸|더 중요|보이지 않|참고|가리기|추가하지|말아줘|가격은 아직|부탁|붙일|붙여|파일|사진 순서|가격 크게|모르|기억이|디자인|분위기|고급스럽|예쁘게|넣지|쓰지|비교는 하지/.test(
        raw,
      )
    )
      return
    let text = dates(raw, asOf)
      .replace(
        /^이 사진이 우리 |^아 |^그때 오는 분들 위해 |^이번엔 |만 알리고 싶고|으로 바뀌었어|인 것도 꼭|사진 보내|이라고 써줘|한다고 써줘|알려줘|확정$/g,
        "",
      )
      .trim()
    const matches = text.match(amount) || []
    const discount = /할인|원\s*(빼주|빼기|내려)/.test(text)
    const corrected =
      matches.length > 1 && /정정|확정|아니|그건 빼고|수정/.test(raw)
    if (corrected)
      text =
        text.slice(0, text.indexOf(matches[0]!)) +
        text.slice(text.lastIndexOf(matches[matches.length - 1]!))
    if (hide) text = text.replace(amount, "").trim()
    const prices = (text.match(amount) || []).map(won)
    const name = text
      .split(amount)[0]
      .replace(/^대표는 |\s*(?:원래|정가|가격|은|는|:)\s*$/g, "")
      .trim()
    if (!text || (!prices.length && !/[가-힣a-zA-Z0-9]/.test(text))) return
    if (
      prices.length > 1 &&
      !discount &&
      !/에서|정가|세트|\+/.test(text) &&
      new Set(prices).size > 1
    ) {
      conflicts.push("어느 가격을 사용할까요?")
      return
    }
    const rate = text.match(/(\d+)\s*%/)
    if (rate && Number(rate[1]) > 100) {
      conflicts.push("할인율을 확인해 주세요.")
      return
    }
    if (
      discount &&
      /원\s*(?:에서|인데|에 |→)|정가|원래/.test(text) &&
      prices.length
    ) {
      const result = rate
        ? (prices[0] * (100 - Number(rate[1]))) / 100
        : prices.length >= 2
          ? prices[0] - prices[1]
          : NaN
      if (Number.isInteger(result)) {
        if (
          result < 0 ||
          ((rate ? prices[1] : prices[2]) !== undefined &&
            (rate ? prices[1] : prices[2]) !== result)
        ) {
          conflicts.push("할인 후 금액을 확인해 주세요.")
          return
        }
        calculations.push({ source: id, result })
        text = /가격은 하나만/.test(clean)
          ? text.replace(amount, "").replace(/원래|에서|내려/g, "") +
            " " +
            result.toLocaleString("ko-KR") +
            "원"
          : text + " · 할인가 " + result.toLocaleString("ko-KR") + "원"
      }
    }
    const row = { id, source, text, prices }
    if (name && prices.length === 1 && !discount) {
      const prior = byName.get(name)
      if (prior) {
        if (
          source === "memo" &&
          /정정|확정|바뀌|수정/.test(raw) &&
          facts.includes(prior)
        ) {
          facts.splice(facts.indexOf(prior), 1, row)
          byName.set(name, row)
          return
        }
        if (
          prior.prices[0] !== prices[0] &&
          !/확정|정정|수정|바뀌/.test(raw + prior.text)
        ) {
          conflicts.push(name + " 가격은 어느 것이 맞나요?")
          if (facts.includes(prior)) facts.splice(facts.indexOf(prior), 1)
        }
        return
      }
      byName.set(name, row)
    }
    facts.push(row)
  }
  active.split("\n").forEach((s, i) => take("memo", i, s))
  for (const doc of docs)
    doc.text
      .split(/\r?\n/)
      .filter((line) => !unsafe.test(line))
      .flatMap((line) => line.split(/\s*\|\s*|(?<=원),\s*/))
      .forEach((line, i) => {
        const t = line
          .replace(/"/g, "")
          .replace(/(?<!\d)[,\t]\s*(?=\d[\d,]*[원]?\s*$)/, " ")
          .replace(/(\d+)$/, "$1원")
          .trim()
        if (unsafe.test(t) || /지난달|참고만/.test(memo) || !t.match(amount))
          return

        const n = t.split(amount)[0].trim()
        if (
          n &&
          /^[가-힣a-zA-Z0-9 +()]{1,40}$/.test(n) &&
          (menu ||
            active.includes(n) ||
            (goals.includes("부분 메뉴판") &&
              n
                .split(/\s+/)
                .some((word) => word.length >= 2 && memo.includes(word))))
        )
          take(doc.id, i, t)
      })
  if (notice) {
    const ds = facts.flatMap(
      (f) => f.text.match(/\d+월\s*\d+일|\d{4}-\d\d-\d\d/g) || [],
    )
    if (
      (new Set(ds).size > 1 && !/부터|까지|~|정상/.test(active)) ||
      (!ds.length && !/요일|매일|\d+시/.test(active))
    )
      conflicts.push("어느 날짜에 적용되나요?")
  }
  if (
    (goals.includes("할인 프로모션") || goals.includes("타임세일")) &&
    /이거|이것/.test(active) &&
    !facts.some((f) => f.source !== "memo")
  )
    conflicts.push("어떤 상품에 적용할까요?")
  if (
    goals.includes("부분 메뉴판") &&
    docs.length &&
    !facts.some((f) => f.prices.length)
  )
    conflicts.push("어떤 메뉴를 소개할까요?")
  if (!facts.length && !conflicts.length)
    conflicts.push("알리고 싶은 내용을 알려 주세요.")
  const question = conflicts[0] || null
  const title =
    goals[0] === "기타"
      ? "안내"
      : goals[0]
          .replace(" 프로모션", "")
          .replace("전체 메뉴판", "메뉴")
          .replace("부분 메뉴판", "메뉴")
  const blocks = [
    { id: "heading", role: "title", text: title },
    ...facts.map((f) => ({
      id: f.id,
      text: f.text,
      role: f.prices.length
        ? menu
          ? "item"
          : "price"
        : /한정|제외|만!|부터|까지|이상|%/.test(f.text)
          ? "accent"
          : "detail",
    })),
  ]
  return {
    goals,
    blocks,
    question,
    facts,
    conflicts,
    calculations,
    groups: [{ id: "main", children: blocks.map((b) => b.id) }],
    mode: "rules",
    publishable: false,
  }
}
