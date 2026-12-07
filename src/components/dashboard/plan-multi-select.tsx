"use client";

import { ChevronDown } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { formatCurrency } from "@/lib/utils";
import { planOptionLabel } from "@/lib/plan-selection";
import type { BillingPeriod, OfferingType } from "@/lib/billing-period";
import { cn } from "@/lib/utils";

export type PlanChoice = {
  id: string;
  name: string;
  type: OfferingType;
  period: BillingPeriod;
  price: number;
};

export function PlanMultiSelect({
  offerings,
  selectedIds,
  onChange,
  className,
}: {
  offerings: PlanChoice[];
  selectedIds: string[];
  onChange: (ids: string[]) => void;
  className?: string;
}) {
  const selected = selectedIds
    .map((id) => offerings.find((plan) => plan.id === id))
    .filter((plan): plan is PlanChoice => !!plan);

  function toggle(id: string) {
    onChange(selectedIds.includes(id) ? selectedIds.filter((item) => item !== id) : [...selectedIds, id]);
  }

  return (
    <div className={cn("space-y-1.5", className)}>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            className="flex w-full items-start justify-between gap-2 rounded-lg border border-input bg-background px-3 py-2 text-left text-sm ring-offset-background focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2"
          >
            <span className="min-w-0 flex-1 whitespace-normal break-words">
              {selected.length === 0 ? (
                <span className="text-muted-foreground">None</span>
              ) : (
                selected.map((plan) => (
                  <span key={plan.id} className="block">
                    {planOptionLabel(plan)}
                  </span>
                ))
              )}
            </span>
            <ChevronDown className="mt-0.5 h-4 w-4 shrink-0 opacity-50" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent className="z-[80] max-h-80 w-[var(--radix-dropdown-menu-trigger-width)] overflow-y-auto">
          <DropdownMenuCheckboxItem
            checked={selectedIds.length === 0}
            onSelect={(event) => event.preventDefault()}
            onCheckedChange={() => onChange([])}
          >
            None
          </DropdownMenuCheckboxItem>
          {offerings.map((plan) => (
            <DropdownMenuCheckboxItem
              key={plan.id}
              checked={selectedIds.includes(plan.id)}
              onSelect={(event) => event.preventDefault()}
              onCheckedChange={() => toggle(plan.id)}
              className="whitespace-normal"
            >
              {planOptionLabel(plan)}
            </DropdownMenuCheckboxItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      {selected.map((plan) => (
        <p key={plan.id} className="text-xs text-muted-foreground">
          {selected.length > 1 ? `${plan.name} · ${formatCurrency(plan.price)}` : formatCurrency(plan.price)}
        </p>
      ))}
    </div>
  );
}
