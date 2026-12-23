export const runtime = "nodejs"

// Keep local artwork and diagnostic files out of production file tracing.
export async function GET(request: Request) {
  if (process.env.NODE_ENV !== "development" || process.env.VERCEL)
    return new Response(null, { status: 404 })
  const { previewGet } = await import("@/lib/ai/creative/previewServer.mjs")
  return previewGet(request)
}

export async function POST(request: Request) {
  if (process.env.NODE_ENV !== "development" || process.env.VERCEL)
    return new Response(null, { status: 404 })
  const { previewPost } = await import("@/lib/ai/creative/previewServer.mjs")
  return previewPost(request)
}
