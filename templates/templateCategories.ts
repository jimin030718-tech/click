export const templateCategories = [
  { id: "promotion", label: "할인&이벤트" },
  { id: "menu", label: "메뉴" },
  { id: "notice", label: "공지&주의" },
  { id: "store-news", label: "매장 소식&안내" },
  { id: "seasonal", label: "세트&시즌" },
] as const

export const templateCategoryFilters = [{ id: "all", label: "전체" }, ...templateCategories] as const

export type TemplateCategoryFilterId = (typeof templateCategoryFilters)[number]["id"]
export type TemplateCategoryId = (typeof templateCategories)[number]["id"]

/** Category is explicit metadata. It does not change the template ID or its layout. */
export type TemplateClassification = {
  readonly templateId: string
  readonly categoryId: TemplateCategoryId
}
