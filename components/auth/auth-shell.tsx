import { Brand } from "@/components/ui/brand";

export const TAGLINE = "หญ้าเนเปียร์ · ข้าวฟ่างยักษ์ · พืชพลังงานชีวมวล";

/**
 * Landscape hero (public/login-bg.webp — replace that one file to change the picture)
 * fading into a fresh mint background, with a white card over it.
 * Shared by the login, forgot and reset password pages.
 */
export function AuthShell({
  title,
  description,
  notice,
  children,
}: {
  title: string;
  description: string;
  notice?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <main className="relative isolate flex min-h-dvh flex-col overflow-hidden bg-gradient-to-b from-[#eaf4ff] via-[#f3f9f2] to-[#e3f1e1]">
      <div className="absolute inset-x-0 top-0 -z-10 h-[34dvh] min-h-60 max-h-[300px] sm:h-[56vh] sm:max-h-[620px]">
        {/* eslint-disable-next-line @next/next/no-img-element -- single static file, already optimised */}
        <img
          src="/login-bg.webp"
          alt=""
          fetchPriority="high"
          className="size-full object-cover object-[45%_100%]"
        />
        <div className="absolute inset-x-0 bottom-0 h-2/5 bg-gradient-to-b from-transparent to-[#f3f9f2]" />
      </div>

      <div className="flex flex-1 items-start justify-center px-4 pb-10 pt-[max(11rem,24dvh)] sm:items-center sm:pt-[22vh]">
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
      </div>

      <p className="pb-5 text-center text-xs font-medium tracking-wide text-[#1f5a2e]/70">
        GROWING TODAY FOR A <span className="text-[#2f8a3e]">GREENER</span> TOMORROW
      </p>
    </main>
  );
}
