"use client";

import { useRouter, usePathname } from "next/navigation";

export function WeekSelector({
  weeks,
  selectedWeek,
}: {
  weeks: string[];
  selectedWeek: string;
}) {
  const router = useRouter();
  const pathname = usePathname();

  return (
    <select
      value={selectedWeek}
      onChange={(e) => router.push(`${pathname}?week=${e.target.value}`)}
      className="rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
    >
      {weeks.map((week) => (
        <option key={week} value={week}>
          Week of{" "}
          {new Date(week).toLocaleDateString("en-US", {
            month: "short",
            day: "numeric",
            year: "numeric",
          })}
        </option>
      ))}
    </select>
  );
}
