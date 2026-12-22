// Offline only: supply original visual without type, then the three provider PNGs.
import { readFile, stat } from "node:fs/promises"
import { isResultPng } from "../validateResultPng.ts"
import { inspectLayers } from "./layeredArt.mjs"
const files = process.argv.slice(2)
const report = {}
try {
  if (files.length !== 4) throw Error("원본 소재 및 순서대로 레이어 3개가 필요합니다.")
  const inputs = []
  for (const file of files) {
    const info = await stat(file)
    if (!info.isFile() || info.size > 12000000) throw Error("파일 크기 오류")
    const bytes = await readFile(file)
    if (!isResultPng(bytes) || bytes.readUInt32BE(16)*bytes.readUInt32BE(20)>6000000)
      throw Error("PNG 확인 필요")
    inputs.push(bytes)
  }
  await inspectLayers(inputs[0],inputs.slice(1),report)
  console.log("픽셀 검사 통과 · 레이어 역할은 별도 확인 필요")
} catch (error) {
  console.error(error.code ? "입력 파일 확인 필요" : error.message)
  process.exitCode = 1
} finally {
  console.log(JSON.stringify(report,null,2))
}
