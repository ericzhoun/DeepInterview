import { NextResponse } from "next/server";
import { serverEnv } from "@/lib/env";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  if (!body || typeof body.transcript !== "string") {
    return NextResponse.json({ error: "Transcript is required." }, { status: 400 });
  }

  try {
    const upstream = await fetch(`${serverEnv.agentApiUrl}/api/import-transcript`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(serverEnv.internalApiSecret
          ? { "x-internal-secret": serverEnv.internalApiSecret }
          : {}),
      },
      body: JSON.stringify(body),
      cache: "no-store",
      signal: AbortSignal.timeout(120_000),
    });
    const json = await upstream.json().catch(() => ({ error: "Invalid agent response." }));
    return NextResponse.json(json, { status: upstream.status });
  } catch {
    return NextResponse.json(
      { error: "The scoring service is unavailable. Please try again." },
      { status: 503 },
    );
  }
}
