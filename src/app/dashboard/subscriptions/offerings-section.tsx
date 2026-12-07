"use client";

import { useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { formatCurrency } from "@/lib/utils";
import {
  BILLING_PERIODS,
  BILLING_PERIOD_LABELS,
  type BillingPeriod,
  type OfferingType,
} from "@/lib/billing-period";
import { Dumbbell, Pencil, Trash2, User, Users, Wallet } from "lucide-react";

export type GymOffering = {
  id: string;
  type: OfferingType;
  name: string;
  price: number;
  period: BillingPeriod;
};

const GROUPS: { type: OfferingType; title: string; hint: string; icon: typeof Wallet }[] = [
  {
    type: "SUBSCRIPTION_PLAN",
    title: "Gym Subscription",
    hint: "Memberships you can assign to a client",
    icon: Wallet,
  },
  {
    type: "PERSONAL_TRAINING",
    title: "Group Class Subscription",
    hint: "Group classes sold by period",
    icon: User,
  },
  {
    type: "GYM_SESSION",
    title: "Personal Trainer",
    hint: "One-to-one training you can assign to a client",
    icon: Dumbbell,
  },
  {
    type: "GROUP_SESSION",
    title: "Group sessions",
    hint: "Classes sold by period",
    icon: Users,
  },
];

type Draft = { name: string; price: string; period: BillingPeriod };

const emptyDraft = (): Draft => ({ name: "", price: "", period: "MONTHLY" });

export function OfferingsSection({
  offerings,
  onRefresh,
}: {
  offerings: GymOffering[];
  onRefresh: () => Promise<void> | void;
}) {
  const { toast } = useToast();
  const [drafts, setDrafts] = useState<Record<OfferingType, Draft>>({
    SUBSCRIPTION_PLAN: emptyDraft(),
    PERSONAL_TRAINING: emptyDraft(),
    GYM_SESSION: emptyDraft(),
    GROUP_SESSION: emptyDraft(),
  });
  const [editingId, setEditingId] = useState<string | null>(null);
  const [savingType, setSavingType] = useState<OfferingType | null>(null);
  const [removingId, setRemovingId] = useState<string | null>(null);

  function setDraft(type: OfferingType, patch: Partial<Draft>) {
    setDrafts((prev) => ({ ...prev, [type]: { ...prev[type], ...patch } }));
  }

  function startEdit(offering: GymOffering) {
    setEditingId(offering.id);
    setDrafts((prev) => ({
      ...prev,
      [offering.type]: {
        name: offering.name,
        price: String(offering.price),
        period: offering.period,
      },
    }));
  }

  function cancelEdit(type: OfferingType) {
    setEditingId(null);
    setDraft(type, emptyDraft());
  }

  async function handleSubmit(e: React.FormEvent, type: OfferingType) {
    e.preventDefault();
    const draft = drafts[type];
    const name = draft.name.trim();
    const price = Number(draft.price);
    if (!name) {
      toast({ title: "Name is required", variant: "destructive" });
      return;
    }
    if (!Number.isFinite(price) || price < 0) {
      toast({ title: "Enter a valid price", variant: "destructive" });
      return;
    }

    const editing = offerings.find((o) => o.id === editingId && o.type === type);
    setSavingType(type);
    try {
      const res = await fetch(editing ? `/api/dashboard/offerings/${editing.id}` : "/api/dashboard/offerings", {
        method: editing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type,
          name,
          price,
          period: draft.period,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast({ title: data.error || "Could not save", variant: "destructive" });
        return;
      }
      toast({ title: editing ? "Updated" : "Created", variant: "success" });
      setEditingId(null);
      setDraft(type, emptyDraft());
      await onRefresh();
    } catch {
      toast({ title: "Something went wrong", variant: "destructive" });
    } finally {
      setSavingType(null);
    }
  }

  async function handleDelete(offering: GymOffering) {
    if (!window.confirm(`Remove “${offering.name}”? Members already assigned keep their dates.`)) return;
    setRemovingId(offering.id);
    try {
      const res = await fetch(`/api/dashboard/offerings/${offering.id}`, { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast({ title: data.error || "Could not remove", variant: "destructive" });
        return;
      }
      if (editingId === offering.id) cancelEdit(offering.type);
      toast({ title: "Removed", variant: "success" });
      await onRefresh();
    } catch {
      toast({ title: "Something went wrong", variant: "destructive" });
    } finally {
      setRemovingId(null);
    }
  }

  return (
    <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
      {GROUPS.map((group) => {
        const items = offerings.filter((o) => o.type === group.type);
        const draft = drafts[group.type];
        const editing = items.some((o) => o.id === editingId);
        const Icon = group.icon;
        return (
          <Card key={group.type} className="rounded-2xl border-border/50 shadow-sm">
            <CardContent className="p-5 space-y-4">
              <div className="flex items-start gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                  <Icon className="h-4 w-4" />
                </span>
                <div>
                  <p className="text-sm font-semibold">{group.title}</p>
                  <p className="text-xs text-muted-foreground mt-0.5">{group.hint}</p>
                </div>
              </div>

              <form onSubmit={(e) => handleSubmit(e, group.type)} className="space-y-3">
                <div className="space-y-1.5">
                  <Label htmlFor={`${group.type}-name`}>Name</Label>
                  <Input
                    id={`${group.type}-name`}
                    value={draft.name}
                    onChange={(e) => setDraft(group.type, { name: e.target.value })}
                    placeholder={
                      group.type === "SUBSCRIPTION_PLAN"
                        ? "Gold monthly"
                        : group.type === "PERSONAL_TRAINING"
                          ? "Morning class"
                          : group.type === "GYM_SESSION"
                            ? "Morning PT"
                            : "Morning batch"
                    }
                    className="rounded-xl"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label htmlFor={`${group.type}-price`}>Price (₹)</Label>
                    <Input
                      id={`${group.type}-price`}
                      type="number"
                      min={0}
                      step="1"
                      value={draft.price}
                      onChange={(e) => setDraft(group.type, { price: e.target.value })}
                      placeholder="1500"
                      className="rounded-xl"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label>Period</Label>
                    <Select
                      value={draft.period}
                      onValueChange={(v: BillingPeriod) => setDraft(group.type, { period: v })}
                    >
                      <SelectTrigger className="rounded-xl">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {BILLING_PERIODS.map((period) => (
                          <SelectItem key={period} value={period}>
                            {BILLING_PERIOD_LABELS[period]}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <div className="flex gap-2">
                  <Button type="submit" disabled={savingType === group.type} className="rounded-xl">
                    {savingType === group.type ? "Saving…" : editing ? "Save changes" : "Create"}
                  </Button>
                  {editing && (
                    <Button
                      type="button"
                      variant="outline"
                      className="rounded-xl"
                      onClick={() => cancelEdit(group.type)}
                    >
                      Cancel
                    </Button>
                  )}
                </div>
              </form>

              <ul className="space-y-2">
                {items.length === 0 ? (
                  <li className="text-xs text-muted-foreground rounded-xl border border-dashed px-3 py-3">
                    None yet
                  </li>
                ) : (
                  items.map((item) => (
                    <li
                      key={item.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-border/60 bg-muted/10 px-3 py-2"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium truncate">{item.name}</p>
                        <p className="text-xs text-muted-foreground">
                          {formatCurrency(item.price)} · {BILLING_PERIOD_LABELS[item.period]}
                        </p>
                      </div>
                      <div className="flex shrink-0 gap-1">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8"
                          aria-label={`Edit ${item.name}`}
                          onClick={() => startEdit(item)}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-rose-600"
                          aria-label={`Remove ${item.name}`}
                          disabled={removingId === item.id}
                          onClick={() => handleDelete(item)}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </li>
                  ))
                )}
              </ul>
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}
