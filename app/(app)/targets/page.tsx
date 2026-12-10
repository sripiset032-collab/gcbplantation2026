import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireSession } from "@/lib/auth";
import { todayInBangkok } from "@/lib/format";
import { getPlants } from "@/lib/plants";
import { canEditTargets, loadTargets } from "@/lib/sales-targets";
import { createClient } from "@/lib/supabase/server";
import { TargetsView } from "@/components/targets/targets-view";
import { TargetEditor } from "@/components/targets/target-editor";

export const metadata: Metadata = { title: "แผนเป้ายอดขายรายเดือน" };

type Search = Promise<{ year?: string; product?: string; source?: string }>;

export default async function TargetsPage({ searchParams }: { searchParams: Search }) {
  const [sp, session, plants] = await Promise.all([searchParams, requireSession(), getPlants()]);
  const role = session.profile.role;
  if (role !== "owner" && role !== "admin") redirect("/dashboard");

  const today = todayInBangkok();
  const thisYear = Number(today.slice(0, 4));
  const y = Number(sp.year);
  const year = Number.isInteger(y) && y > 2000 && y < 2100 ? y : thisYear;

  const supabase = await createClient();
  const [data, canEdit] = await Promise.all([loadTargets(supabase, plants, year), canEditTargets(supabase)]);

  const source = data.sources.find((s) => s.code === sp.source) ?? null;
  const product = data.products.includes(sp.product ?? "") ? (sp.product as string) : null;
  const currentMonth = year === thisYear ? Number(today.slice(5, 7)) - 1 : null;

  return (
    <TargetsView
      data={data}
      currentMonth={currentMonth}
      readOnlyNote={data.tableReady && !canEdit ? "ดูได้อย่างเดียว · แก้แผนได้เฉพาะคุณศุมิตรา ศรีพิเศษ" : null}
      filters={{ product, sourceId: source?.id ?? null, sourceCode: source?.code ?? null }}
      editor={
        data.tableReady && canEdit ? (
          <TargetEditor
            year={year}
            defaultMonth={currentMonth ?? 0}
            sources={data.sources}
            products={data.products}
            targets={data.targets}
          />
        ) : null
      }
    />
  );
}
