import type { Metadata } from "next";
import { requireWorkPages } from "@/lib/auth";
import { loadCutReview } from "@/lib/cut-review";
import { getPlants } from "@/lib/plants";
import { CutReviewView } from "@/components/activities/cut-review-view";

export const metadata: Metadata = { title: "รออนุมัติการตัด" };

/** Step 55: Project manager อนุมัติ/รวมการตัดที่บันทึกจากหน้ากิจกรรมกับใบส่งมอบ */
export default async function CutReviewPage() {
  const [session, plants] = await Promise.all([requireWorkPages(), getPlants()]);
  const data = await loadCutReview(plants);
  return <CutReviewView data={data} role={session.profile.role} userId={session.userId} />;
}
