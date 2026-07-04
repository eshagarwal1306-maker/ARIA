import { NextRequest, NextResponse } from "next/server";

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const grantId = searchParams.get("grant_id");
  const connectionId = searchParams.get("connection_id");

  if (!grantId || !connectionId) {
    return NextResponse.json({ error: "grant_id and connection_id required" }, { status: 400 });
  }

  const backendUrl = process.env.BACKEND_URL || "http://127.0.0.1:8000";
  const res = await fetch(
    `${backendUrl}/api/aria/grant-draft?grant_id=${encodeURIComponent(grantId)}&connection_id=${encodeURIComponent(connectionId)}`
  );

  if (!res.ok) {
    return NextResponse.json({ error: "Backend error" }, { status: res.status });
  }

  const data = await res.json();
  return NextResponse.json(data);
}
