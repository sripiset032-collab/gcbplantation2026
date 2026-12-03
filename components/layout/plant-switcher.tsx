"use client";

import { useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Building2, ChevronDown, LoaderCircle } from "lucide-react";
import { ALL_PLANTS_LABEL } from "@/lib/constants";
import type { Plant } from "@/lib/types";

export function PlantSwitcher({ plants }: { plants: Plant[] }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [pending, startTransition] = useTransition();

  const current = searchParams.get("plant") ?? "";
  const value = plants.some((p) => p.code === current) ? current : "";

  function handleChange(code: string) {
    const params = new URLSearchParams(searchParams.toString());
    if (code) params.set("plant", code);
    else params.delete("plant");
    const query = params.toString();
    startTransition(() => {
      router.push(query ? `${pathname}?${query}` : pathname, { scroll: false });
    });
  }

  return (
    <label className="relative flex w-full items-center sm:w-72">
      <span className="sr-only">เลือก Plant</span>
      <span className="pointer-events-none absolute left-3 text-emerald-700">
        {pending ? (
          <LoaderCircle className="size-4 animate-spin" aria-hidden />
        ) : (
          <Building2 className="size-4" aria-hidden />
        )}
      </span>
      <select
        value={value}
        onChange={(e) => handleChange(e.target.value)}
        className="h-10 w-full appearance-none rounded-lg border border-slate-300 bg-white pl-9 pr-9 text-sm font-medium text-slate-800 shadow-sm outline-none transition focus:border-emerald-500 focus:ring-4 focus:ring-emerald-100"
      >
        <option value="">{ALL_PLANTS_LABEL}</option>
        {plants.map((plant) => (
          <option key={plant.id} value={plant.code}>
            {plant.name}
          </option>
        ))}
      </select>
      <ChevronDown className="pointer-events-none absolute right-3 size-4 text-slate-400" aria-hidden />
    </label>
  );
}
