import { copy, studies } from "./brief.mjs"
const wine = "#621930",
  cream = "#fff4d9",
  red = "#c12d37",
  mint = "#134b43"
const t = (id, font, size, x, y, color = wine, options = {}) => ({
  id,
  text: copy[id] ?? id,
  font,
  size,
  x,
  y,
  color,
  ...options,
})
const center = { align: "center" }
const line = (x, y, w, color = wine) =>
  `<path d="M${x} ${y}h${w}" stroke="${color}" stroke-width="1.3"/>`
const rect = (x, y, w, h, color, r = 0) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${color}" rx="${r}"/>`
const star = (x, y, r, c) =>
  `<path transform="translate(${x} ${y}) scale(${r / 20})" d="M0 -20 Q2 -2 20 0 Q2 2 0 20 Q-2 2 -20 0 Q-2 -2 0 -20" fill="${c}"/>`
export function study(style) {
  const scene = {
    direction: studies[style],
    frame: [0, 0, 600],
    paper: cream,
    decor: "",
  }
  switch (style) {
    case "premium":
      return {
        ...scene,
        decor: line(44, 54, 162) + line(394, 54, 162) + line(44, 731, 512),
        layers: [
          t("badge", "sans", 15, 300, 47, wine, { ...center, tracking: 4 }),
          t("title", "serif", 87, 300, 94, wine, { ...center, tracking: 3 }),
          t("note", "serif", 23, 44, 762),
          t("price", "bold", 35, 556, 756, wine, {
            align: "right",
            runs: undefined,
          }),
        ],
      }
    case "editorial":
      return {
        ...scene,
        frame: [160, 90, 540],
        paper: "#f5ebd7",
        decor: line(26, 63, 548) + line(26, 754, 548),
        layers: [
          t("Strawberry", "latin", 102, 25, 96, wine, { tracking: -3 }),
          t("badge", "bold", 15, 26, 31, wine, { tracking: 3 }),
          t("LATTE", "latin", 19, 574, 28, wine, {
            align: "right",
            tracking: 4,
          }),
          t("title", "display", 102, 26, 276, wine, {
            split: 2,
            leading: 102,
            tracking: -2,
          }),
          t("note", "serif", 21, 26, 530),
          t("price", "bold", 39, 574, 775, wine, { align: "right" }),
        ],
      }
    case "graphic":
      return {
        ...scene,
        paper: "#dc4039",
        frame: [84, 82, 500],
        panels: [
          [0, 0, 600, 165],
          [0, 688, 600, 840],
        ],
        decor:
          rect(0, 0, 600, 165, "#dc4039") +
          rect(0, 688, 600, 152, "#ffda78") +
          star(43, 250, 26, cream) +
          star(44, 531, 21, cream),
        layers: [
          t("title", "heavy", 134, 300, 32, cream, {
            ...center,
            tracking: -4,
            angle: -3,
          }),
          t("badge", "bold", 19, 33, 298, cream, {
            vertical: true,
            tracking: 3,
          }),
          t("note", "bold", 23, 30, 752, "#73211b"),
          t("price", "heavy", 67, 570, 730, "#73211b", { align: "right" }),
        ],
      }
    case "hand":
      return {
        ...scene,
        frame: [0, 0, 600],
        decor:
          `<path d="M310 161q80 -26 174 -23" stroke="${red}" stroke-width="3" fill="none"/>` +
          star(539, 79, 16, red),
        layers: [
          t("title", "brush", 128, 300, 55, wine, {
            ...center,
            angle: -7,
            runs: [{ from: 0, to: 2, color: red, size: 139 }],
          }),
          t("badge", "hand", 23, 56, 226, wine, { angle: -12 }),
          t("note", "hand", 37, 49, 741),
          t("price", "hand", 46, 551, 726, wine, { align: "right", angle: 0 }),
        ],
      }
    case "retro":
      return {
        ...scene,
        paper: "#f9e6bb",
        frame: [44, 73, 510],
        panels: [
          [0, 0, 600, 167],
          [0, 682, 600, 840],
        ],
        decor:
          rect(0, 0, 600, 167, mint) +
          rect(0, 682, 600, 158, mint) +
          line(30, 704, 540, cream) +
          star(61, 97, 23, cream) +
          star(539, 97, 23, cream),
        layers: [
          t("badge", "latin", 20, 300, 22, cream, {
            ...center,
            tracking: 5,
            radius: 340,
          }),
          t("title", "retro", 94, 300, 58, cream, {
            ...center,
            tracking: 7,
            shadow: 3,
          }),
          t("note", "retro", 28, 36, 751, cream),
          t("price", "retro", 53, 564, 738, cream, { align: "right" }),
        ],
      }
    case "scale":
      return {
        ...scene,
        frame: [-28, -70, 730],
        panels: [[0, 0, 144, 840]],
        decor: rect(0, 0, 144, 840, "#ac172b"),
        layers: [
          t("title", "heavy", 111, 78, 42, cream, {
            vertical: true,
            tracking: -5,
            ...center,
          }),
          t("badge", "bold", 17, 69, 617, cream, { angle: 90, tracking: 3 }),
          t("LATTE", "latin", 119, 162, 29, "#a91627", { tracking: -4 }),
          t("note", "bold", 19, 168, 777, wine),
          t("price", "heavy", 41, 574, 767, wine, { align: "right" }),
        ],
      }
    default:
      throw Error("Unknown study")
  }
}
export function hybrid(plan) {
  const layers = Object.entries(copy).map(([id, text]) => ({
    ...plan[id],
    id,
    text,
  }))
  const [title, price, badge, note] = layers
  // Cluster subordinate information in the same reading column when the
  // proposed headline is split and the lower facts are far away.
  if (
    title.split &&
    title.align !== "center" &&
    note.y - title.y > title.size * 4
  ) {
    const gap = Math.round(title.size * 0.42)
    note.y = title.y + Math.round(title.size * (1 + title.leading / 100)) + gap
    note.x = price.x = title.x
    note.align = price.align = title.align
    price.y = note.y + note.size + gap
    badge.y = Math.max(26, title.y - badge.size - gap)
  }
  return { frame: [0, 0, 600], paper: cream, layers, direction: plan.concept }
}
// Proofed alternative for the first C plate only, not a default service layout.
export function editorialProof(plan) {
  const ink = "#5b1424"
  return {
    ...hybrid(plan),
    decor:
      line(38, 77, 524, ink) +
      line(38, 555, 195, ink) +
      line(38, 766, 524, ink) +
      star(253, 48, 12, ink),
    layers: [
      t("badge", "bold", 16, 38, 40, ink, { tracking: 3 }),
      t("Strawberry", "latin", 100, 32, 100, ink, { tracking: -3, sx: 1.04 }),
      t("Latte", "latin", 31, 562, 32, ink, { align: "right" }),
      t("title", plan.title.font, 104, 33, 265, ink, {
        split: 2,
        leading: 104,
        tracking: -5,
      }),
      t("note", plan.note.font, 21, 38, 507, ink),
      t("price", plan.price.font, 47, 36, 585, ink),
      t("FRESH STRAWBERRY", "sans", 13, 38, 789, ink, { tracking: 3 }),
      t("01", "latin", 20, 562, 782, ink, { align: "right" }),
    ],
  }
}
