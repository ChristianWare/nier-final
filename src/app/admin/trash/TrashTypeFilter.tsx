"use client";

import { useRouter } from "next/navigation";
import FilterSelect, {
  type FilterOption,
} from "@/components/shared/FilterSelect/FilterSelect";

/** "Show: Drivers (2)" — changes ?type= on the Trash page. */
export default function TrashTypeFilter({
  value,
  options,
}: {
  value: string;
  options: FilterOption<string>[];
}) {
  const router = useRouter();
  return (
    <FilterSelect
      label='Show'
      value={value}
      options={options}
      onChange={(v) =>
        router.push(v === "all" ? "/admin/trash" : `/admin/trash?type=${v}`)
      }
    />
  );
}
