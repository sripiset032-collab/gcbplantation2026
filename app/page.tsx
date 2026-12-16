import { redirect } from "next/navigation";

// /dashboard พาบทบาท Admin ไปหน้ากิจกรรมเอง (step 43)
export default function Home() {
  redirect("/dashboard");
}
