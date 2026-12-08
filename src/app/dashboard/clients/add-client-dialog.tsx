"use client";

import { useState, useEffect } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { DatePickerField } from "@/components/ui/date-picker-field";
import { format as formatDateFns } from "date-fns";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { formatCurrency } from "@/lib/utils";
import { isPackagePlan, latestEndDate, sumPrices } from "@/lib/plan-selection";
import { PlanMultiSelect } from "@/components/dashboard/plan-multi-select";
import { GroupSlotSelect } from "@/components/dashboard/group-slot-select";
import {
  BILLING_PERIOD_LABELS,
  todayYmd,
  type BillingPeriod,
  type OfferingType,
} from "@/lib/billing-period";

type Props = { open: boolean; onOpenChange: (open: boolean) => void };

type SubscriptionStatusOption = "ACTIVE" | "EXPIRED" | "CANCELLED";

type OfferingOption = {
  id: string;
  name: string;
  type: OfferingType;
  period: BillingPeriod;
  price: number;
};

type CreatedClient = {
  name: string;
  whatsappUrl: string | null;
};

const defaultForm = {
  fullName: "",
  phone: "",
  email: "",
  address: "",
  dateOfBirth: "",
  offeringIds: [] as string[],
  groupSlot: "",
  personalTrainerId: "",
  subscriptionStartDate: "",
  subscriptionEndDate: "",
  subscriptionStatus: "ACTIVE" as SubscriptionStatusOption,
  totalAmount: "",
  amountPaid: "0",
};

function combinedAmount(plans: OfferingOption[], trainer?: OfferingOption): string {
  if (plans.length === 0 && !trainer) return "";
  return String(sumPrices([...plans.map((plan) => plan.price), trainer?.price]));
}

export function AddClientDialog({ open, onOpenChange }: Props) {
  const [form, setForm] = useState(defaultForm);
  const [loading, setLoading] = useState(false);
  const [endDatePickerOpen, setEndDatePickerOpen] = useState(false);
  const [offerings, setOfferings] = useState<OfferingOption[]>([]);
  const [created, setCreated] = useState<CreatedClient | null>(null);
  const { toast } = useToast();

  useEffect(() => {
    if (open) setEndDatePickerOpen(false);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    fetch("/api/dashboard/offerings")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data || !Array.isArray(data.offerings)) return;
        setOfferings(data.offerings);
      })
      .catch(() => {
        if (!cancelled) setOfferings([]);
      });
    return () => {
      cancelled = true;
    };
  }, [open]);

  function applySelection(offeringIds: string[], personalTrainerId: string) {
    const plans = offeringIds
      .map((id) => offerings.find((p) => p.id === id && isPackagePlan(p.type)))
      .filter((plan): plan is OfferingOption => !!plan);
    const trainer = offerings.find((p) => p.id === personalTrainerId && p.type === "GYM_SESSION");
    setForm((f) => {
      const start = plans.length > 0 ? f.subscriptionStartDate || todayYmd() : f.subscriptionStartDate;
      return {
        ...f,
        offeringIds: plans.map((plan) => plan.id),
        personalTrainerId: trainer?.id ?? "",
        subscriptionStartDate: start,
        subscriptionEndDate:
          plans.length > 0 && start ? latestEndDate(start, plans.map((plan) => plan.period)) : f.subscriptionEndDate,
        totalAmount: combinedAmount(plans, trainer),
      };
    });
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.fullName.trim()) {
      toast({ title: "Full name is required", variant: "destructive" });
      return;
    }
    setLoading(true);
    try {
      const res = await fetch("/api/dashboard/clients/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: form.fullName.trim(),
          phone: form.phone.trim() || null,
          email: form.email.trim() || null,
          address: form.address.trim() || null,
          dateOfBirth: form.dateOfBirth || null,
          offeringIds: form.offeringIds,
          groupSlot: form.groupSlot || null,
          personalTrainerId: form.personalTrainerId || null,
          subscriptionStartDate: form.subscriptionStartDate || null,
          subscriptionEndDate: form.subscriptionEndDate || null,
          subscriptionStatus: form.subscriptionStatus,
          totalAmount: parseFloat(form.totalAmount) || 0,
          amountPaid: parseFloat(form.amountPaid) || 0,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast({ title: data.error || "Failed to add client", variant: "destructive" });
        return;
      }
      const name = form.fullName.trim();
      setForm(defaultForm);
      onOpenChange(false);
      window.dispatchEvent(new CustomEvent("clients-refresh"));
      setCreated({
        name,
        whatsappUrl: typeof data.whatsappUrl === "string" && data.whatsappUrl ? data.whatsappUrl : null,
      });
    } catch {
      toast({ title: "Something went wrong", variant: "destructive" });
    } finally {
      setLoading(false);
    }
  }

  function sendWelcome() {
    if (!created?.whatsappUrl) {
      toast({ title: "This client has no phone number", variant: "destructive" });
      return;
    }
    window.open(created.whatsappUrl, "_blank", "noopener,noreferrer");
    setCreated(null);
  }

  return (
    <>
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Add Client</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid gap-2">
            <Label htmlFor="fullName">Full Name *</Label>
            <Input
              id="fullName"
              value={form.fullName}
              onChange={(e) => setForm((f) => ({ ...f, fullName: e.target.value }))}
              placeholder="John Doe"
              required
            />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="grid gap-2">
              <Label htmlFor="phone">Phone</Label>
              <Input
                id="phone"
                value={form.phone}
                onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
                placeholder="+91..."
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                type="email"
                value={form.email}
                onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                placeholder="john@example.com"
              />
            </div>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="address">Address</Label>
            <Input
              id="address"
              value={form.address}
              onChange={(e) => setForm((f) => ({ ...f, address: e.target.value }))}
              placeholder="City, State"
            />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="dateOfBirth">Date of Birth</Label>
            <DatePickerField
              value={form.dateOfBirth || undefined}
              onChange={(d) =>
                setForm((f) => ({
                  ...f,
                  dateOfBirth: d ? formatDateFns(d, "yyyy-MM-dd") : "",
                }))
              }
              placeholder="mm/dd/yyyy"
              dateOfBirthMode
            />
          </div>
          <div className="grid gap-2">
            <Label>Subscription</Label>
            <PlanMultiSelect
              offerings={offerings.filter((plan) => isPackagePlan(plan.type))}
              selectedIds={form.offeringIds}
              onChange={(ids) => applySelection(ids, form.personalTrainerId)}
            />
          </div>
          <div className="grid gap-2">
            <Label>Group Slot</Label>
            <GroupSlotSelect
              value={form.groupSlot}
              onChange={(slot) => setForm((f) => ({ ...f, groupSlot: slot }))}
            />
          </div>
          <div className="grid gap-2">
            <Label>Personal Trainer</Label>
            <Select
              value={form.personalTrainerId || "__none__"}
              onValueChange={(v) => applySelection(form.offeringIds, v === "__none__" ? "" : v)}
            >
              <SelectTrigger className="h-auto min-h-10 whitespace-normal py-2 text-left [&>span]:line-clamp-none [&>span]:whitespace-normal">
                <SelectValue placeholder="None" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__none__">None</SelectItem>
                {offerings
                  .filter((plan) => plan.type === "GYM_SESSION")
                  .map((plan) => (
                    <SelectItem key={plan.id} value={plan.id}>
                      {plan.name} · {BILLING_PERIOD_LABELS[plan.period]}
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
            {(() => {
              const trainer = offerings.find(
                (p) => p.id === form.personalTrainerId && p.type === "GYM_SESSION"
              );
              return trainer ? (
                <p className="text-xs text-muted-foreground">{formatCurrency(trainer.price)}</p>
              ) : null;
            })()}
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="grid gap-2">
              <Label htmlFor="subStart">Subscription Start</Label>
              <DatePickerField
                value={form.subscriptionStartDate || undefined}
                onChange={(d) => {
                  const start = d ? formatDateFns(d, "yyyy-MM-dd") : "";
                  setForm((f) => {
                    const plans = f.offeringIds
                      .map((id) => offerings.find((p) => p.id === id && isPackagePlan(p.type)))
                      .filter((plan): plan is OfferingOption => !!plan);
                    return {
                      ...f,
                      subscriptionStartDate: start,
                      subscriptionEndDate:
                        start && plans.length > 0
                          ? latestEndDate(start, plans.map((plan) => plan.period))
                          : f.subscriptionEndDate,
                    };
                  });
                  if (d) setTimeout(() => setEndDatePickerOpen(true), 0);
                }}
                placeholder="mm/dd/yyyy"
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="subEnd">Subscription End</Label>
              <DatePickerField
                value={form.subscriptionEndDate || undefined}
                open={endDatePickerOpen}
                onOpenChange={setEndDatePickerOpen}
                onChange={(d) =>
                  setForm((f) => ({
                    ...f,
                    subscriptionEndDate: d ? formatDateFns(d, "yyyy-MM-dd") : "",
                  }))
                }
                placeholder="mm/dd/yyyy"
                fromDate={form.subscriptionStartDate ? new Date(form.subscriptionStartDate) : undefined}
              />
            </div>
          </div>
          <div className="grid gap-2">
            <Label>Status</Label>
            <Select
              value={form.subscriptionStatus}
              onValueChange={(v: SubscriptionStatusOption) =>
                setForm((f) => ({ ...f, subscriptionStatus: v }))
              }
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ACTIVE">Active</SelectItem>
                <SelectItem value="EXPIRED">Expired</SelectItem>
                <SelectItem value="CANCELLED">Cancelled</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="grid gap-2">
              <Label htmlFor="totalAmount">Total Amount (₹)</Label>
              <Input
                id="totalAmount"
                type="number"
                min="0"
                step="0.01"
                value={form.totalAmount}
                onChange={(e) => setForm((f) => ({ ...f, totalAmount: e.target.value }))}
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="amountPaid">Amount Paid (₹)</Label>
              <Input
                id="amountPaid"
                type="number"
                min="0"
                step="0.01"
                value={form.amountPaid}
                onChange={(e) => setForm((f) => ({ ...f, amountPaid: e.target.value }))}
              />
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={loading}>
              {loading ? "Adding..." : "Add Client"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
    <Dialog open={created != null} onOpenChange={(next) => { if (!next) setCreated(null); }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {created ? `${created.name} created successfully` : "Client created successfully"}
          </DialogTitle>
        </DialogHeader>
        {!created?.whatsappUrl ? (
          <p className="text-sm text-muted-foreground">This client has no phone number.</p>
        ) : null}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => setCreated(null)}>
            Close
          </Button>
          <Button type="button" className="h-auto whitespace-normal" disabled={!created?.whatsappUrl} onClick={sendWelcome}>
            Send WhatsApp welcome message
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
    </>
  );
}
