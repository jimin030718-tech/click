"use client"

// 2단계(정보 입력)에서 최종 템플릿일 때 보여주는 부분.
// - 글자 입력칸: 템플릿에 실제로 있는 글자칸마다 하나씩 (묶인 "가격 · 기간"은 2개)
// - 대표 글자칸(제목)의 값은 form.title 에도 같이 넣습니다 → 다음 단계 버튼·글꼴 미리보기가 그대로 동작
// - 가게 정보 불러오기: 새 템플릿에는 주소·연락처를 넣을 맞는 칸이 없어서 가게 이름·로고만 채웁니다.
// 상태는 useDesignFlow(finalTexts)에 있고, 이 파일은 화면만 그립니다.

import type { DesignFlowState } from "@/components/create/useDesignFlow"
import type { FinalTemplateEntry } from "@/components/create/templateCatalog"
import { buildFinalTextInputs } from "@/components/create/finalTextFields"
import LoadBusinessInfo from "@/components/create/LoadBusinessInfo"
import RememberBusinessInfo from "@/components/create/RememberBusinessInfo"

type ImageSlot = FinalTemplateEntry["template"]["imageSlots"][number]

/** 사진 업로드 칸 제목 (템플릿 메모에 메인·확대 사진이 적혀 있으면 함께 알려줌) */
export function finalPhotoTitle(slot: ImageSlot | undefined, index: number, count: number) {
  const role = slot?.cropIntent === "main" ? "메인 사진" : slot?.cropIntent === "detail" ? "확대(디테일) 사진" : ""
  if (count === 1) return role ? `${role}을 올려주세요` : "메인 사진을 올려주세요"
  return role ? `사진 ${index + 1} · ${role}을 올려주세요` : `사진 ${index + 1}을 올려주세요`
}

export function renderFinalTextSection(flow: DesignFlowState, entry: FinalTemplateEntry) {
  const {
    form,
    finalTexts,
    updateFinalText,
    updateForm,
    setActiveField,
    logoPreview,
    setLogoPreview,
    skipLogo,
    uploads,
  } = flow
  const inputs = buildFinalTextInputs(entry.template)
  const hasLogoSlot = entry.template.logoSlots.length > 0

  const change = (key: string, required: boolean, value: string) => {
    updateFinalText(key, value)
    if (required) updateForm("title", value)
  }

  return (
    <>
      <LoadBusinessInfo
        form={form}
        updateForm={updateForm}
        placeFieldLabel="가격"
        logoPreview={logoPreview}
        setLogoPreview={setLogoPreview}
        skipLogo={skipLogo || !hasLogoSlot}
        fillable={["brandName", "logo"]}
      />
      <div className="dynamic-fields">
        {inputs.map((input) => {
          const value = finalTexts[input.key] ?? ""
          const long = input.field === "info"
          return (
            <label
              key={input.key}
              className={long ? "wide" : undefined}
              onFocus={() => setActiveField(input.field.toUpperCase())}
            >
              <span>
                {input.label}{" "}
                {input.required ? <b className="required">필수</b> : <b>선택</b>}
                <em>{value.length}/{input.maxLength}</em>
              </span>
              {long ? (
                <textarea
                  maxLength={input.maxLength}
                  value={value}
                  onChange={(event) => change(input.key, input.required, event.target.value)}
                  placeholder={input.placeholder}
                />
              ) : (
                <input
                  maxLength={input.maxLength}
                  value={value}
                  onChange={(event) => change(input.key, input.required, event.target.value)}
                  placeholder={input.placeholder}
                />
              )}
              {input.groupName && (
                <small className="field-question">
                  &quot;{input.groupName}&quot; 칸에 함께 들어가요. 적은 것만 이어서 보여드려요.
                </small>
              )}
            </label>
          )
        })}
        <label onFocus={() => setActiveField("BRAND")}>
          <span>
            가게 이름 <b>선택</b>
            <em>{form.brandName.length}/24</em>
          </span>
          <input
            maxLength={24}
            value={form.brandName}
            onChange={(event) => updateForm("brandName", event.target.value)}
            placeholder="예: 느린 오후 책방"
          />
          <small className="field-question">
            이 템플릿에는 가게 이름 칸이 없어서 포스터에는 나오지 않아요. 내 가게 정보로 기억해 둘 수 있어요.
          </small>
        </label>
      </div>
      <RememberBusinessInfo
        brandName={form.brandName}
        // 적은 문구 속 전화번호·인스타(@아이디)를 찾아 기억합니다.
        info={inputs.map((input) => finalTexts[input.key] ?? "").join(" ")}
        logoUrl={skipLogo || !hasLogoSlot ? null : uploads.urlOf(logoPreview)}
      />
    </>
  )
}
