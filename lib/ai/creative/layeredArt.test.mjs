import test from "node:test"
import assert from "node:assert/strict"
import sharp from "sharp"
import { createLive } from "./live.mjs"
import { createTransport, loadSettings } from "./transport.mjs"
import { unwrapLayered } from "./typography.mjs"
import { artPrompt, inspectLayers } from "./layeredArt.mjs"
import { fixture, mockConfig, sample, offline, googleAnswer } from "./fixture.mjs"

const uri = (b) => "data:image/png;base64," + b.toString("base64")
const width = 300, height = 400
const rectangle = async (x, y, w, h, color) => {
  const patch = await sharp({ create: { width:w, height:h, channels:4, background:color } }).png().toBuffer()
  return sharp({ create:{ width,height,channels:4,background:"#00000000" } })
    .composite([{input:patch,left:x,top:y}]).png().toBuffer()
}
const background = await sharp({ create:{ width,height,channels:4,background:"#fff7ee" } }).png().toBuffer()
const decoration = await rectangle(24,152,45,55,"#c77980")
const product = await rectangle(107,113,86,160,"#af2b42")
const frames = [background, decoration, product]
const original = await sharp(background).composite(frames.slice(1).map(input => ({input}))).png().toBuffer()
const layerResponse = (layers = frames) => Response.json({
  layers: layers.map(b => ({url:uri(b)})), usage:{cost:0.123}
})
const create = (options = {}, respond) => {
  const calls = []
  const api = createLive({...mockConfig,layered:true,layerLimit:1,...options}, {
    send: async (url,opt) => {
      const body = JSON.parse(opt.body)
      calls.push([url, body])
      if (respond) {
        const r = await respond(url,opt,body)
        if (r) return r
      }
      if (url.endsWith("/layer-decomposition")) return layerResponse()
      if (url.startsWith("https://fal.run/"))
        return Response.json({images:[{url:uri(original)}],usage:{cost:0.15}})
      const value = await offline(url,opt)
      const result = await value.json()
      if (!value.ok || !result.steps) return Response.json(result,{status:value.status})
      const plan = JSON.parse(result.steps[0].content[0].text)
      if (plan.layers && !plan.typography)
        plan.typography = plan.layers.filter(b=>b.role!=="photo").map(b=>({
          id:b.id, align:"center", family:"sans-serif",weight:800,color:plan.ink
        }))
      return googleAnswer(plan)
    }
  })
  return {api,calls}
}
const split = (draft,more={}) => ({action:"separate",draft,consent:true,rights:true,allowLayers:true,...more})

test("live settings default to full canvas with separately disabled paid splitting; photo mode retained", () => {
  assert.equal(loadSettings({}).layered,true)
  assert.equal(loadSettings({}).layerLimit,0)
  assert.equal(loadSettings({CLICK_CREATIVE_STYLE:"photo"}).layered,false)
  assert.equal(loadSettings({CLICK_APPROVED_LAYER_CALLS:"6"}).layerLimit,0)
})
test("art direction uses actual geometry, no labels or template boxes", () => {
  const prompt = artPrompt(fixture())
  assert.match(prompt,/full-bleed/)
  assert.match(prompt,/Do not render any ad copy/)
  assert.match(prompt,/"hero":\{"role":"photo","left":0.081/)
  assert.match(prompt,/"role":"price"/)
  assert.doesNotMatch(prompt,/6,500원/)
})
test("2K poster artwork then optional 3-layer split, separately budgeted", async () => {
  const {api,calls} = create()
  const first = await api.run(sample)
  assert.equal(first.layered,true)
  assert.equal(first.image,uri(original))
  assert.equal(first.visualLayers,undefined)
  assert.equal(calls.length,2)
  assert.equal(calls[1][1].aspect_ratio,"3:4")
  assert.equal(calls[1][1].resolution,"2K")
  assert.equal(calls[1][1].thinking_level,"high")
  assert.equal(calls[1][1].sync_mode,false)
  assert.equal(api.status().layers,1)
  const separated = await api.run(split(first.draft))
  assert.equal(calls.length,3)
  assert.match(calls[2][0],/nano-banana-3\/layer-decomposition$/)
  assert.equal(calls[2][1].layers.length,3)
  assert.equal(calls[2][1].image_url,first.image)
  assert.equal(calls[2][1].resolution,"2K")
  assert.equal(separated.visualLayers.length,3)
  assert.equal(separated.layerMetrics.meanError,0)
  assert.deepEqual(separated.design,first.design)
  assert.equal(separated.usage.llmCalls,0)
  assert.equal(separated.usage.imageCalls,0)
  assert.equal(separated.usage.layerCalls,1)
  assert.equal(separated.usage.layerCostUSD,0.123)
  assert.equal(api.status().layers,0)
  const edited = await api.run({action:"edit",draft:separated.draft,consent:true,rights:true,edit:"가격만 8500원으로 변경"})
  assert.equal(edited.design.pages[0].find(x=>x.role==="price").text,"8,500원")
  assert.deepEqual(edited.visualLayers,separated.visualLayers)
  assert.equal(calls.length,4)
  assert.equal(edited.usage.imageCalls,0)
  assert.equal(edited.usage.layerCalls,0)
})
test("typography is independently validated before any paid image request", async () => {
  const p = fixture()
  p.typography = p.layers.filter(b=>b.role!=="photo").map(b=>({id:b.id,align:"left",family:"sans-serif",weight:800,color:p.ink}))
  assert.equal(unwrapLayered(p).typography.main.align,"left")
  p.typography[0].color="#fff7ee"
  const {api,calls}=create({},(url)=>url.includes("googleapis.com")?googleAnswer(p):null)
  await assert.rejects(api.run(sample),/타이포그래피/)
  assert.equal(calls.length,1)
})
test("only explicitly marked style images reach fal, source product comes first", async () => {
  const { api,calls } = create()
  await api.run({...sample,files:[
    {id:"photo1",role:"food",data:uri(original)},
    {id:"photo2",role:"reference",data:uri(decoration)},
    {id:"photo3",role:"store",data:uri(background)},
  ]})
  assert.match(calls[1][0],/\/edit$/)
  assert.deepEqual(calls[1][1].image_urls,[uri(original),uri(decoration)])
  assert.match(calls[1][1].prompt,/visual style guidance only/)
})
test("split refuses absent independent budget, draft or explicit permission before external calls", async () => {
  const {api,calls} = create({layerLimit:0})
  const first = await api.run(sample)
  await assert.rejects(api.run(split(first.draft)), /횟수/)
  await assert.rejects(api.run(split(first.draft,{allowLayers:false})), /동의/)
  await assert.rejects(api.run(split("missing")), /만료/)
  assert.equal(calls.length,2)
})
test("malformed layer response, no automatic retry and original remains usable", async () => {
  const {api,calls} = create({layerLimit:2},(url) => url.endsWith("/layer-decomposition") ? layerResponse([background,product]) : null)
  const first = await api.run(sample)
  await assert.rejects(api.run(split(first.draft)), /개수/)
  assert.equal(api.status().layers,1)
  await assert.rejects(api.run(split(first.draft)), /이미/)
  assert.equal(calls.length,3)
  const edited = await api.run({action:"edit",draft:first.draft,consent:true,rights:true,edit:"가격만 8500원으로 변경"})
  assert.equal(edited.image,first.image)
  assert.equal(calls.length,4)
})
test("wrong dimensions, fake transparency, transparent background and distorted recomposition rejected", async () => {
  await assert.rejects(inspectLayers(original,[background,await sharp(decoration).resize(10,10).png().toBuffer(),product]),/크기 불일치/)
  await assert.rejects(inspectLayers(original,[background,background,product]),/전경 알파/)
  await assert.rejects(inspectLayers(original,[decoration,decoration,product]),/배경 투명/)
  const altered = await rectangle(0,0,270,340,"#000000")
  await assert.rejects(inspectLayers(original,[background,altered,product]),/재합성 차이/)
})
test("provider URL injection and invalid PNG rejected on mock transport without fetching", async () => {
  for (const replacement of ["http://127.0.0.1/private","data:image/svg+xml;base64,QQ=="]) {
    const io = createTransport(mockConfig,async () => Response.json({
      layers:[{url:uri(background)},{url:replacement},{url:uri(product)}]
    }))
    await assert.rejects(io.separate(uri(original),uri(original),{layerCalls:0}),/다운로드 차단|PNG/)
  }
})
test("layered poster refuses mask before sending photos", async () => {
  const {api,calls}=create()
  await assert.rejects(api.run({...sample, files:[
    {id:"photo1",role:"food",data:uri(original)}, {id:"photo2",role:"mask",data:uri(product)}
  ]}),/편집 마스크/)
  assert.equal(calls.length,0)
})
test("layered image ratio guard rejects square response", async () => {
  const square = await sharp(original).resize(300,300).png().toBuffer()
  const {api,calls}=create({},(url) => url.startsWith("https://fal.run/") ? Response.json({images:[{url:uri(square)}]}) : null)
  await assert.rejects(api.run(sample),/비율/)
  assert.equal(calls.length,2)
})

test("sparse 254 is repaired on output, diagnostic stats describe input", async () => {
  const data = await sharp(background).ensureAlpha().raw().toBuffer()
  data[3] = 254
  const input = [await sharp(data,{raw:{width,height,channels:4}}).png().toBuffer(), decoration, product]
  const report = {}
  await inspectLayers(original,input,report)
  assert.equal(report.alpha[0].partial,1)
  assert.equal((await sharp(input[0]).ensureAlpha().raw().toBuffer())[3],255)
})
test("holes, alpha 253 and widespread 254 fail with three measurements", async () => {
  for (const [alpha,count] of [[0,1],[253,1],[254,121]]) {
    const data = await sharp(background).ensureAlpha().raw().toBuffer()
    for (let i=0;i<count;i++) data[4*i+3] = alpha
    const image = await sharp(data,{raw:{width,height,channels:4}}).png().toBuffer()
    const report = {}
    await assert.rejects(inspectLayers(original,[image,decoration,product],report),/배경 투명/)
    assert.equal(report.alpha.length,3)
    assert.equal(report.alpha[0].minimum,alpha)
    assert.ok(Number.isFinite(report.meanError))
  }
})
test("opaque second layer flags possible order mismatch without swapping", async () => {
  const report = {}
  await assert.rejects(inspectLayers(original,[decoration,background,product],report),/배경 투명/)
  assert.equal(report.possibleOrderMismatch,true)
})
test("empty decor allowed, empty product refused", async () => {
  const blank = await rectangle(0,0,1,1,"#00000000")
  const plain = await sharp(background).composite([{input:product}]).png().toBuffer()
  await inspectLayers(plain,[background,blank,product])
  await assert.rejects(inspectLayers(original,[background,decoration,blank]),/전경 알파/)
})
