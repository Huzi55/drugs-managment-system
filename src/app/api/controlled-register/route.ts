import { NextRequest, NextResponse } from "next/server";
import { listControlledDrugRegister } from "@/db/store";
import { requirePermission } from "@/lib/auth";
import { buildControlledRegisterWorkbook } from "@/lib/reports-excel";
import { buildControlledRegisterCsv, buildControlledRegisterPdf } from "@/lib/reports-pdf";

export async function GET(req: NextRequest) {
  const guard = requirePermission(req, "pos.controlled_drug_sale");
  if (!guard.ok) return guard.response;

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

  const todayStamp = new Date().toISOString().slice(0, 10);

  if (format === "xlsx") {
    const buffer = await buildControlledRegisterWorkbook(data);
    const filename = `drap-controlled-register-${todayStamp}.xlsx`;
    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${filename}"`,
      },
    });
  }

  if (format === "pdf") {
    const buffer = await buildControlledRegisterPdf(data);
    const filename = `drap-controlled-register-${todayStamp}.pdf`;
    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${filename}"`,
      },
    });
  }

  if (format === "csv") {
    const csvText = buildControlledRegisterCsv(data);
    const filename = `drap-controlled-register-${todayStamp}.csv`;
    return new NextResponse(csvText, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
      },
    });
  }

  return NextResponse.json(data);
}
