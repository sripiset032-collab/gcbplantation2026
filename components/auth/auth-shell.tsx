import { Leaf, Scale, Truck } from "lucide-react";
import { Brand } from "@/components/ui/brand";

export const TAGLINE = "หญ้าเนเปียร์ · ข้าวฟ่างยักษ์ · พืชพลังงานชีวมวล";

const FEATURES = [
  { icon: Leaf, text: "ติดตามความคืบหน้าแผน vs ผลจริง 5 ขั้นตอน" },
  { icon: Scale, text: "บันทึกต้นทุนแยกแปลงย่อยและส่วนกลาง Plant" },
  { icon: Truck, text: "ส่งมอบ ใบชั่งน้ำหนัก และติดตามใบสั่งซื้อ PO" },
];

function FeatureList({ compact = false }: { compact?: boolean }) {
  return (
    <ul className={compact ? "space-y-2.5 text-sm text-emerald-50" : "space-y-4 text-emerald-50"}>
      {FEATURES.map(({ icon: Icon, text }) => (
        <li key={text} className="flex items-center gap-3">
          <span className={compact ? "grid size-8 shrink-0 place-items-center rounded-lg bg-white/15" : "grid size-10 shrink-0 place-items-center rounded-xl bg-white/15"}>
            <Icon className={compact ? "size-4" : "size-5"} aria-hidden />
          </span>
          {text}
        </li>
      ))}
    </ul>
  );
}

/** Green panel describing the system (left column on desktop, below the card on phones). */
function IntroPanel() {
  return (
    <section className="relative hidden flex-col justify-between overflow-hidden bg-gradient-to-br from-[#1f5a2e] via-[#1a4d28] to-[#0f2f19] p-12 text-white lg:flex">
      {/* faint photo texture */}
      {/* eslint-disable-next-line @next/next/no-img-element -- decorative */}
      <img src="/login-bg.webp" alt="" aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-1/2 w-full object-cover object-bottom opacity-20 mix-blend-luminosity [mask-image:linear-gradient(to_top,black_45%,transparent)]" />
      <div className="relative flex items-center gap-2 text-lg font-semibold">
        <Leaf className="size-6" aria-hidden /> GCB Plantation
      </div>
      <div className="relative space-y-7">
        <h2 className="font-thai text-4xl font-semibold leading-tight">
          บริหารแปลงพืชพลังงาน
          <br />
          ตั้งแต่เตรียมดินจนถึงส่งมอบลูกค้า
        </h2>
        <FeatureList />
      </div>
      <p className="relative text-sm">
        <span className="text-emerald-100">หญ้าเนเปียร์</span>
        <span className="text-emerald-300/70"> · </span>
        <span className="font-semibold text-orange-300">ข้าวฟ่างยักษ์</span>
        <span className="text-emerald-300/70"> · </span>
        <span className="text-emerald-100">พืชพลังงานชีวมวล</span>
      </p>
    </section>
  );
}

/**
 * Login / forgot / reset password layout.
 * Photo: public/login-bg.webp — replace that one file to change the picture.
 */
export function AuthShell({
  title,
  description,
  notice,
  intro = false,
  children,
}: {
  title: string;
  description: string;
  notice?: React.ReactNode;
  /** Show the green "about the system" panel (login page) */
  intro?: boolean;
  children: React.ReactNode;
}) {
  return (
    <main className={intro ? "grid min-h-dvh lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]" : "grid min-h-dvh"}>
      {intro && <IntroPanel />}

      <div className="relative isolate flex min-h-dvh flex-col overflow-hidden bg-gradient-to-b from-[#eaf4ff] via-[#f3f9f2] to-[#e3f1e1]">
        <div className="absolute inset-x-0 top-0 -z-10 h-[34dvh] min-h-60 max-h-[300px] sm:h-[56vh] sm:max-h-[620px]">
          {/* eslint-disable-next-line @next/next/no-img-element -- single static file, already optimised */}
          <img src="/login-bg.webp" alt="" fetchPriority="high" className="size-full object-cover object-[45%_100%]" />
          <div className="absolute inset-x-0 bottom-0 h-2/5 bg-gradient-to-b from-transparent to-[#f3f9f2]" />
        </div>

        <div className="flex flex-1 flex-col items-center justify-start gap-5 px-4 pb-8 pt-[max(11rem,24dvh)] sm:justify-center sm:pt-[22vh]">
          <div className="w-full max-w-sm space-y-7 rounded-3xl border border-white bg-white/95 p-6 shadow-[0_24px_60px_-16px_rgba(31,90,46,0.35)] backdrop-blur-md sm:p-8">
            <div className="space-y-3">
              <Brand />
              <p className="text-[13px] font-semibold">
                <span className="text-[#1f5a2e]">หญ้าเนเปียร์</span>
                <span className="text-slate-400"> · </span>
                <span className="text-[#c2410c]">ข้าวฟ่างยักษ์</span>
                <span className="text-slate-400"> · </span>
                <span className="text-[#1f5a2e]">พืชพลังงานชีวมวล</span>
              </p>
            </div>
            <div className="space-y-1">
              <h1 className="text-2xl font-bold text-[#1f5a2e]">{title}</h1>
              <p className="text-sm text-slate-600">{description}</p>
            </div>
            {notice}
            {children}
          </div>

          {intro && (
            <section className="w-full max-w-sm space-y-4 rounded-3xl bg-gradient-to-br from-[#1f5a2e] to-[#0f2f19] p-6 text-white shadow-lg lg:hidden">
              <h2 className="text-lg font-semibold leading-snug">บริหารแปลงพืชพลังงาน ตั้งแต่เตรียมดินจนถึงส่งมอบลูกค้า</h2>
              <FeatureList compact />
            </section>
          )}
        </div>

        <p className="pb-5 text-center text-xs font-medium tracking-wide text-[#1f5a2e]/70">
          GROWING TODAY FOR A <span className="text-[#2f8a3e]">GREENER</span> TOMORROW
        </p>
      </div>
    </main>
  );
}
