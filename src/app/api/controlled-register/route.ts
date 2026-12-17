import { NextRequest, NextResponse } from "next/server";
import { listControlledDrugRegister } from "@/db/store";
import { requireAuth } from "@/lib/auth";
import { buildControlledRegisterWorkbook } from "@/lib/reports-excel";

export async function GET(req: NextRequest) {
  const auth = requireAuth(req);
  if (!auth.ok) return auth.response;

  const { role } = auth.ctx.user;
  if (role !== "owner" && role !== "pharmacist") {
    return NextResponse.json(
      { error: "DRAP Controlled Drug Register is restricted to Owner and Pharmacist roles." },
      { status: 403 }
    );
  }

  const { searchParams } = new URL(req.url);
  const from = searchParams.get("from") || undefined;
  const to = searchParams.get("to") || undefined;
  const productId = searchParams.get("product_id") || searchParams.get("productId") || undefined;
  const entryType = searchParams.get("entry_type") || searchParams.get("entryType") || undefined;
  const search = searchParams.get("search") || undefined;
  const format = searchParams.get("format") || "json";

  const data = listControlledDrugRegister({
    from,
    to,
    productId,
    entryType,
    search,
  });

  if (format === "xlsx") {
    const buffer = await buildControlledRegisterWorkbook(data);
    const filename = `drap-controlled-register-${new Date().toISOString().slice(0, 10)}.xlsx`;
    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${filename}"`,
      },
    });
  }

  return NextResponse.json(data);
}
