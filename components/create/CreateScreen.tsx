"use client"

import { useRouter } from "next/navigation"
import { useAppState } from "@/state/AppState"
import { DesignFlow } from "@/components/create/DesignFlow"
import { getTemplateEntry } from "@/components/create/templateCatalog"

export default function CreateScreen({ templateId }: { templateId: string }) {
  const router = useRouter()
  const { editorReturnTo } = useAppState()
  // 예전 템플릿과 최종 템플릿을 한 번에 찾습니다.
  const entry = getTemplateEntry(templateId)
  if (!entry) return null

  return (
    <DesignFlow
      entry={entry}
      onBack={() => router.push(editorReturnTo, { scroll: false })}
    />
  )
}
