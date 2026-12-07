import { crc32, inflateSync } from "node:zlib"

const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
const maxEdge = 8192
const maxPixels = 20_000_000
const maxDecodedBytes = 96 * 1024 * 1024

// Channel counts and legal sample depths from the PNG format.
const formats = new Map<number, { channels: number; depths: number[] }>([
  [0, { channels: 1, depths: [1, 2, 4, 8, 16] }],
  [2, { channels: 3, depths: [8, 16] }],
  [3, { channels: 1, depths: [1, 2, 4, 8] }],
  [4, { channels: 2, depths: [8, 16] }],
  [6, { channels: 4, depths: [8, 16] }],
])

const adam7 = [
  [0, 0, 8, 8], [4, 0, 8, 8], [0, 4, 4, 8], [2, 0, 4, 4],
  [0, 2, 2, 4], [1, 0, 2, 2], [0, 1, 1, 2],
]

export function isResultPng(bytes: Buffer): boolean {
  if (bytes.length < 45 || !bytes.subarray(0, 8).equals(signature)) return false
  if (bytes.readUInt32BE(8) !== 13 || bytes.toString("ascii", 12, 16) !== "IHDR") return false

  const width = bytes.readUInt32BE(16)
  const height = bytes.readUInt32BE(20)
  const depth = bytes[24]
  const color = bytes[25]
  const format = formats.get(color)
  const interlaced = bytes[28]
  if (!width || !height || width > maxEdge || height > maxEdge || width * height > maxPixels ||
      !format?.depths.includes(depth) || bytes[26] !== 0 || bytes[27] !== 0 || interlaced > 1) return false

  const data: Buffer[] = []
  let offset = 8
  let palette = false
  let idatEnded = false
  let ended = false
  while (offset + 12 <= bytes.length) {
    const size = bytes.readUInt32BE(offset)
    const start = offset + 8
    const end = start + size
    if (end + 4 > bytes.length || crc32(bytes.subarray(offset + 4, end)) !== bytes.readUInt32BE(end)) return false
    const type = bytes.toString("latin1", offset + 4, start)
    if (!/^[A-Za-z]{4}$/.test(type)) return false
    if (data.length && type !== "IDAT") idatEnded = true
    if (type === "IHDR" && offset !== 8) return false
    if (type === "PLTE") {
      if (palette || data.length || size < 3 || size > 768 || size % 3 || color === 0 || color === 4 ||
          (color === 3 && size / 3 > 2 ** depth)) return false
      palette = true
    } else if (type === "IDAT") {
      if (idatEnded || (color === 3 && !palette)) return false
      data.push(bytes.subarray(start, end))
    } else if (type === "IEND") {
      ended = size === 0 && end + 4 === bytes.length
      break
    } else if (type !== "IHDR" && (type[0] === type[0].toUpperCase() || /^(acTL|fcTL|fdAT)$/.test(type))) {
      return false
    }
    offset = end + 4
  }
  if (!ended || !data.length) return false

  const passes = (interlaced ? adam7 : [[0, 0, 1, 1]]).flatMap(([x, y, dx, dy]) => {
    const columns = Math.ceil((width - x) / dx)
    const rows = Math.ceil((height - y) / dy)
    return columns > 0 && rows > 0 ? [{ rows, stride: 1 + Math.ceil(columns * depth * format.channels / 8) }] : []
  })
  const expected = passes.reduce((total, { rows, stride }) => total + rows * stride, 0)
  if (expected > maxDecodedBytes) return false

  try {
    const pixels = inflateSync(Buffer.concat(data), { maxOutputLength: expected })
    if (pixels.length !== expected) return false
    let rowStart = 0
    for (const { rows, stride } of passes) {
      for (let row = 0; row < rows; row++, rowStart += stride) {
        if (pixels[rowStart] > 4) return false
      }
    }
    return true
  } catch {
    return false
  }
}
