import Creative from "@/lib/ai/creative/Creative"
import CreativeStudio from "@/lib/ai/creative/CreativeStudio"
import { enabledEnvironment } from "@/lib/ai/creative/service/settings"

export default async function Page() {
  // 스위치가 꺼져 있으면 로그인도 확인하지 않고 기존 화면을 그대로 보여 줍니다.
  if (!enabledEnvironment(process.env)) return <Creative />
  const { creativeService } = await import("@/lib/ai/creative/service")
  return (await creativeService.canUse()) ? <CreativeStudio /> : <Creative />
}
