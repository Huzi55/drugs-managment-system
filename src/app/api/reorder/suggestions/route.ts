import { NextRequest, NextResponse } from "next/server";
import { getSmartReorderSuggestions } from "@/db/store";
import { requirePermission } from "@/lib/auth";

export async function GET(req: NextRequest) {
  const guard = requirePermission(req, "purchases.manage");
  if (!guard.ok) return guard.response;

  return NextResponse.json(getSmartReorderSuggestions());
}
