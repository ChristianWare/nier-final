"use client";

import { useRouter } from "next/navigation";
import FilterSelect, {
  type FilterOption,
} from "@/components/shared/FilterSelect/FilterSelect";

/** "Show: Drivers (2)" — changes ?type= on the Trash page (keeps ?q=). */
export default function TrashTypeFilter({
  value,
  q,
  options,
}: {
  value: string;
  /** The search, kept when the type changes. */
  q: string;
  options: FilterOption<string>[];
}) {
  const router = useRouter();
  return (
    <FilterSelect
      label='Show'
      value={value}
      options={options}
      onChange={(v) => {
        const usp = new URLSearchParams();
        if (v !== "all") usp.set("type", v);
        if (q) usp.set("q", q);
        const qs = usp.toString();
        router.push(`/admin/trash${qs ? `?${qs}` : ""}`);
      }}
    />
  );
}
