import { NextResponse } from "next/server";

export async function POST() {
  return NextResponse.json(
    {
      ok: false,
      error: "Use /api/carriers/webhook/[provider]/[token] for tenant-isolated webhooks",
    },
    { status: 410 }
  );
}