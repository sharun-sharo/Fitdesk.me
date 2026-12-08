"use client";

import { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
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
import { formatCurrency, formatDate, isExpiringWithinDays } from "@/lib/utils";
import { BILLING_PERIOD_LABELS, todayYmd, type BillingPeriod, type OfferingType } from "@/lib/billing-period";
import { isPackagePlan, latestEndDate, planTypeLabel, sumPrices } from "@/lib/plan-selection";
import { PlanMultiSelect } from "@/components/dashboard/plan-multi-select";
import { GroupSlotSelect } from "@/components/dashboard/group-slot-select";
import { isGroupSlot } from "@/lib/group-slots";
import { ArrowLeft, User, IndianRupee, Pencil, Calendar, History, CreditCard, Plus, Upload, Camera, Trash2 } from "lucide-react";
import { EditClientDialog } from "./edit-client-dialog";
import { useToast } from "@/hooks/use-toast";

type SubscriptionStatusOption = "ACTIVE" | "EXPIRED" | "CANCELLED";

type Payment = { id: string; amount: number; paymentDate: string; paymentMethod: string | null };

type ClientHistoryEntry = { id: string; message: string; createdAt: string };

type PlanDetail = {
  id: string;
  name: string;
  type: OfferingType;
  period: BillingPeriod;
  price: number;
};

type Client = {
  id: string;
  fullName: string;
  phone: string | null;
  email: string | null;
  address: string | null;
  profilePhoto: string | null;
  joinDate: string;
  dateOfBirth: string | null;
  subscriptionStartDate: string | null;
  subscriptionEndDate: string | null;
  subscriptionStatus: string;
  plans?: PlanDetail[];
  trainer?: PlanDetail | null;
  offeringIds?: string[];
  personalTrainerId?: string | null;
  groupSlot?: string | null;
  totalAmount: number;
  amountPaid: number;
  storedAmountPaid?: number;
  payments: Payment[];
  history?: ClientHistoryEntry[];
};

const EMPTY_PLANS: PlanDetail[] = [];

function normalizeError(msg: string | undefined): string {
  if (!msg || msg.trim() === "" || /^\d+\s*error(s)?$/i.test(msg.trim())) {
    return "Something went wrong. Please try again.";
  }
  return msg;
}

export function ClientProfile({ client, offerings }: { client: Client; offerings: PlanDetail[] }) {
  const router = useRouter();
  const { toast } = useToast();
  const [editOpen, setEditOpen] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [deletingPhoto, setDeletingPhoto] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [subscriptionFormOpen, setSubscriptionFormOpen] = useState(false);
  const [endDatePickerOpen, setEndDatePickerOpen] = useState(false);
  const [subForm, setSubForm] = useState({
    offeringIds: [] as string[],
    groupSlot: "",
    personalTrainerId: "",
    subscriptionStartDate: "",
    subscriptionEndDate: "",
    subscriptionStatus: "ACTIVE" as SubscriptionStatusOption,
  });
  const [subSaving, setSubSaving] = useState(false);
  const pending = client.totalAmount - client.amountPaid;
  const expiringSoon =
    client.subscriptionEndDate &&
    client.subscriptionStatus === "ACTIVE" &&
    isExpiringWithinDays(client.subscriptionEndDate, 7);

  const plans = client.plans ?? EMPTY_PLANS;
  const trainer = client.trainer ?? null;
  const groupSlot = client.groupSlot && isGroupSlot(client.groupSlot) ? client.groupSlot : "";
  const hasSubscription =
    plans.length > 0 || !!trainer || !!groupSlot || !!client.subscriptionStartDate || !!client.subscriptionEndDate;
  const detailTotal = sumPrices([...plans.map((plan) => plan.price), trainer?.price]);

  useEffect(() => {
    if (!subscriptionFormOpen) return;
    setEndDatePickerOpen(false);
    setSubForm({
      offeringIds: plans.map((plan) => plan.id),
      groupSlot,
      personalTrainerId: trainer?.id ?? client.personalTrainerId ?? "",
      subscriptionStartDate: client.subscriptionStartDate?.slice(0, 10) ?? "",
      subscriptionEndDate: client.subscriptionEndDate?.slice(0, 10) ?? "",
      subscriptionStatus: (client.subscriptionStatus as SubscriptionStatusOption) || "ACTIVE",
    });
  }, [subscriptionFormOpen, client, plans, trainer?.id]);

  async function handleSaveSubscription(e: React.FormEvent) {
    e.preventDefault();
    setSubSaving(true);
    try {
      const res = await fetch(`/api/dashboard/clients/${client.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          offeringIds: subForm.offeringIds,
          groupSlot: subForm.groupSlot || null,
          personalTrainerId: subForm.personalTrainerId || null,
          totalAmount: sumPrices([
            ...subForm.offeringIds.map((id) => offerings.find((plan) => plan.id === id)?.price),
            offerings.find((plan) => plan.id === subForm.personalTrainerId)?.price,
          ]),
          subscriptionStartDate: subForm.subscriptionStartDate || null,
          subscriptionEndDate: subForm.subscriptionEndDate || null,
          subscriptionStatus: subForm.subscriptionStatus && ["ACTIVE", "EXPIRED", "CANCELLED"].includes(subForm.subscriptionStatus)
            ? subForm.subscriptionStatus
            : "ACTIVE",
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast({ title: normalizeError(data.error) || "Failed to update subscription", variant: "destructive" });
        return;
      }
      toast({ title: "Subscription updated", variant: "success" });
      setSubscriptionFormOpen(false);
      router.refresh();
    } catch {
      toast({ title: "Something went wrong", variant: "destructive" });
    } finally {
      setSubSaving(false);
    }
  }

  async function handlePhotoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append("photo", file);
      const res = await fetch(`/api/dashboard/clients/${client.id}/photo`, {
        method: "POST",
        body: formData,
      });
      let data: { error?: string; profilePhoto?: string } = {};
      try {
        data = await res.json();
      } catch {
        toast({ title: "Upload failed. Please try again.", variant: "destructive" });
        return;
      }
      if (!res.ok) {
        toast({ title: normalizeError(data.error) || "Upload failed", variant: "destructive" });
        return;
      }
      toast({ title: "Profile photo updated", variant: "success" });
      router.refresh();
    } catch (err) {
      console.error("Profile photo upload error:", err);
      toast({ title: "Upload failed. Please try again.", variant: "destructive" });
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  }

  async function handleDeletePhoto() {
    setDeletingPhoto(true);
    try {
      const res = await fetch(`/api/dashboard/clients/${client.id}/photo`, {
        method: "DELETE",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast({ title: normalizeError(data.error) || "Failed to remove photo", variant: "destructive" });
        return;
      }
      toast({ title: "Profile photo removed", variant: "success" });
      router.refresh();
    } catch {
      toast({ title: "Failed to remove photo", variant: "destructive" });
    } finally {
      setDeletingPhoto(false);
    }
  }

  const initial = client.fullName.trim().slice(0, 2).toUpperCase();
  const photoUrl = client.profilePhoto ?? null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <Button variant="ghost" size="icon" asChild>
            <Link href="/dashboard/clients">
              <ArrowLeft className="h-4 w-4" />
            </Link>
          </Button>
          <div className="flex items-center gap-4">
            <div className="relative group">
              <div className="h-20 w-20 rounded-full overflow-hidden border-2 border-border bg-muted flex items-center justify-center shrink-0">
                {photoUrl ? (
                  <img src={photoUrl} alt="" className="h-full w-full object-cover" />
                ) : (
                  <span className="text-2xl font-semibold text-muted-foreground">{initial}</span>
                )}
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/gif,image/webp"
                className="hidden"
                onChange={handlePhotoUpload}
              />
              <Button
                type="button"
                size="sm"
                variant="secondary"
                className="absolute -bottom-1 left-1/2 -translate-x-1/2 rounded-full h-8 w-8 p-0 shadow-md opacity-0 group-hover:opacity-100 transition-opacity"
                onClick={() => fileInputRef.current?.click()}
                disabled={uploading}
                title="Upload photo"
              >
                <Camera className="h-4 w-4" />
              </Button>
            </div>
            <div>
              <h1 className="text-2xl font-bold">{client.fullName}</h1>
              <p className="text-muted-foreground">Client profile</p>
              <div className="flex flex-wrap items-center gap-2 mt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="rounded-lg gap-1.5"
                onClick={() => fileInputRef.current?.click()}
                disabled={uploading}
              >
                <Upload className="h-4 w-4" />
                {uploading ? "Uploading…" : "Upload photo"}
              </Button>
              {photoUrl && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="rounded-lg gap-1.5 text-destructive hover:text-destructive hover:bg-destructive/10"
                  onClick={handleDeletePhoto}
                  disabled={deletingPhoto}
                >
                  <Trash2 className="h-4 w-4" />
                  {deletingPhoto ? "Removing…" : "Delete photo"}
                </Button>
              )}
            </div>
            </div>
          </div>
        </div>
        </div>
      <EditClientDialog
        client={{
          id: client.id,
          fullName: client.fullName,
          phone: client.phone,
          email: client.email,
          address: client.address,
          dateOfBirth: client.dateOfBirth,
          subscriptionStartDate: client.subscriptionStartDate,
          subscriptionEndDate: client.subscriptionEndDate,
          subscriptionStatus: client.subscriptionStatus,
          totalAmount: client.totalAmount,
        }}
        open={editOpen}
        onOpenChange={setEditOpen}
      />

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0">
            <CardTitle className="flex items-center gap-2 text-lg">
              <User className="h-5 w-5" />
              Details
            </CardTitle>
            <Button
              size="sm"
              className="rounded-lg shrink-0"
              onClick={() => setEditOpen(true)}
            >
              <Pencil className="h-4 w-4 mr-1.5" />
              Edit
            </Button>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <p><span className="text-muted-foreground">Phone:</span> {client.phone || "—"}</p>
            <p><span className="text-muted-foreground">Email:</span> {client.email || "—"}</p>
            <p><span className="text-muted-foreground">Address:</span> {client.address || "—"}</p>
            <p>
              <span className="text-muted-foreground">Date of birth:</span>{" "}
              {client.dateOfBirth ? formatDate(client.dateOfBirth) : "—"}
            </p>
            <p><span className="text-muted-foreground">Join date:</span> {formatDate(client.joinDate)}</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex items-center justify-between gap-4">
              <CardTitle className="flex items-center gap-2 text-lg">
                <IndianRupee className="h-5 w-5" />
                Payments
              </CardTitle>
              <Button size="sm" className="rounded-lg shrink-0" asChild>
                <Link href={`/dashboard/payments?record=${client.id}`}>
                  <Plus className="h-4 w-4 mr-1.5" />
                  Add payment
                </Link>
              </Button>
            </div>
          </CardHeader>
          <CardContent className="space-y-2">
            <p className="text-sm">
              Total: {formatCurrency(client.totalAmount)} · Paid:{" "}
              {formatCurrency(client.amountPaid)}
            </p>
            {pending > 0 && (
              <p className="text-amber-600 font-medium">
                Pending: {formatCurrency(pending)}
              </p>
            )}
            {client.payments.length === 0 &&
              client.storedAmountPaid != null &&
              client.storedAmountPaid > 0 && (
                <p className="text-muted-foreground text-sm">
                  Amount paid was entered on record (e.g. from import) but no
                  payment transaction exists yet. Record a payment to add one.
                </p>
            )}
            <div className="mt-4 space-y-1 max-h-48 overflow-y-auto">
              {client.payments.length === 0 ? (
                <p className="text-muted-foreground text-sm">No payments yet</p>
              ) : (
                client.payments.map((p) => (
                  <div
                    key={p.id}
                    className="flex justify-between text-sm py-1 border-b last:border-0"
                  >
                    <span>{formatDate(p.paymentDate)}</span>
                    <span>{formatCurrency(p.amount)}</span>
                  </div>
                ))
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <CreditCard className="h-5 w-5" />
            Subscriptions
          </CardTitle>
          <p className="text-sm text-muted-foreground font-normal">
            Current subscription and add or update dates
          </p>
        </CardHeader>
        <CardContent className="space-y-4">
          <div>
            <p className="text-sm font-medium text-muted-foreground mb-2">Existing subscription</p>
            {plans.length === 0 && !trainer && !groupSlot ? (
              <p className="text-sm text-muted-foreground mb-3">No subscription plan or personal trainer.</p>
            ) : null}
            {hasSubscription ? (
              <div className="rounded-xl border bg-muted/20 p-4 space-y-2">
                {plans.map((plan) => (
                  <p key={plan.id}>
                    <span className="font-medium">{plan.name}</span>
                    <span className="text-muted-foreground">
                      {" "}
                      · {planTypeLabel(plan.type)} · {BILLING_PERIOD_LABELS[plan.period]} · {formatCurrency(plan.price)}
                    </span>
                  </p>
                ))}
                {groupSlot ? (
                  <p>
                    <span className="text-muted-foreground">Group Slot:</span> {groupSlot}
                  </p>
                ) : null}
                {trainer ? (
                  <p>
                    <span className="font-medium">{trainer.name}</span>
                    <span className="text-muted-foreground">
                      {" "}
                      · Personal Trainer · {BILLING_PERIOD_LABELS[trainer.period]} · {formatCurrency(trainer.price)}
                    </span>
                  </p>
                ) : null}
                <p>
                  <span className="text-muted-foreground">Total price:</span> {formatCurrency(detailTotal)}
                </p>
                <p>
                  <span className="text-muted-foreground">Start:</span>{" "}
                  {client.subscriptionStartDate ? formatDate(client.subscriptionStartDate) : "—"}
                </p>
                <p>
                  <span className="text-muted-foreground">Expires:</span>{" "}
                  {client.subscriptionEndDate ? formatDate(client.subscriptionEndDate) : "—"}
                </p>
                <p>
                  <span className="text-muted-foreground">Status:</span>{" "}
                  <Badge
                    variant={
                      client.subscriptionStatus === "ACTIVE"
                        ? "success"
                        : client.subscriptionStatus === "EXPIRED"
                        ? "destructive"
                        : "secondary"
                    }
                  >
                    {client.subscriptionStatus}
                  </Badge>
                  {expiringSoon && (
                    <Badge variant="warning" className="ml-1">Expiring soon</Badge>
                  )}
                </p>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">No subscription set. Add one below.</p>
            )}
          </div>
          {subscriptionFormOpen ? (
            <form onSubmit={handleSaveSubscription} className="space-y-4 rounded-xl border p-4 bg-muted/10">
              <p className="text-sm font-medium">Add / Update subscription</p>
              <div className="space-y-2">
                <Label>Subscription</Label>
                <PlanMultiSelect
                  offerings={offerings.filter((plan) => isPackagePlan(plan.type))}
                  selectedIds={subForm.offeringIds}
                  onChange={(ids) => {
                    const chosen = ids
                      .map((id) => offerings.find((plan) => plan.id === id && isPackagePlan(plan.type)))
                      .filter((plan): plan is PlanDetail => !!plan);
                    setSubForm((f) => {
                      const start = chosen.length > 0 ? f.subscriptionStartDate || todayYmd() : f.subscriptionStartDate;
                      return {
                        ...f,
                        offeringIds: chosen.map((plan) => plan.id),
                        subscriptionStartDate: start,
                        subscriptionEndDate:
                          chosen.length > 0 && start
                            ? latestEndDate(start, chosen.map((plan) => plan.period))
                            : f.subscriptionEndDate,
                      };
                    });
                  }}
                />
              </div>
              <div className="space-y-2">
                <Label>Group Slot</Label>
                <GroupSlotSelect
                  value={subForm.groupSlot}
                  onChange={(slot) => setSubForm((f) => ({ ...f, groupSlot: slot }))}
                />
              </div>
              <div className="space-y-2">
                <Label>Personal Trainer</Label>
                <Select
                  value={subForm.personalTrainerId || "__none__"}
                  onValueChange={(v) =>
                    setSubForm((f) => ({ ...f, personalTrainerId: v === "__none__" ? "" : v }))
                  }
                >
                  <SelectTrigger className="h-auto min-h-10 whitespace-normal rounded-xl py-2 text-left [&>span]:line-clamp-none [&>span]:whitespace-normal">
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
                  const selected = offerings.find((plan) => plan.id === subForm.personalTrainerId);
                  return selected ? (
                    <p className="text-xs text-muted-foreground">{formatCurrency(selected.price)}</p>
                  ) : null;
                })()}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>Start date</Label>
                  <DatePickerField
                    value={subForm.subscriptionStartDate || undefined}
                    onChange={(d) => {
                      const start = d ? formatDateFns(d, "yyyy-MM-dd") : "";
                      setSubForm((f) => {
                        const chosen = f.offeringIds
                          .map((id) => offerings.find((plan) => plan.id === id))
                          .filter((plan): plan is PlanDetail => !!plan);
                        return {
                          ...f,
                          subscriptionStartDate: start,
                          subscriptionEndDate:
                            start && chosen.length > 0
                              ? latestEndDate(start, chosen.map((plan) => plan.period))
                              : f.subscriptionEndDate,
                        };
                      });
                      if (d) setTimeout(() => setEndDatePickerOpen(true), 0);
                    }}
                    placeholder="mm/dd/yyyy"
                  />
                </div>
                <div className="space-y-2">
                  <Label>Expires (end date)</Label>
                  <DatePickerField
                    value={subForm.subscriptionEndDate || undefined}
                    open={endDatePickerOpen}
                    onOpenChange={setEndDatePickerOpen}
                    onChange={(d) =>
                      setSubForm((f) => ({
                        ...f,
                        subscriptionEndDate: d ? formatDateFns(d, "yyyy-MM-dd") : "",
                      }))
                    }
                    placeholder="mm/dd/yyyy"
                    fromDate={subForm.subscriptionStartDate ? new Date(subForm.subscriptionStartDate) : undefined}
                  />
                </div>
              </div>
              <div className="space-y-2">
                <Label>Status</Label>
                <Select
                  value={subForm.subscriptionStatus}
                  onValueChange={(v: SubscriptionStatusOption) =>
                    setSubForm((f) => ({ ...f, subscriptionStatus: v }))
                  }
                >
                  <SelectTrigger className="rounded-xl">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ACTIVE">Active</SelectItem>
                    <SelectItem value="EXPIRED">Expired</SelectItem>
                    <SelectItem value="CANCELLED">Cancelled</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="rounded-xl border bg-background px-4 py-3">
                <p className="text-sm text-muted-foreground">Total price</p>
                <p className="text-lg font-semibold">
                  {formatCurrency(
                    sumPrices([
                      ...subForm.offeringIds.map((id) => offerings.find((plan) => plan.id === id)?.price),
                      offerings.find((plan) => plan.id === subForm.personalTrainerId)?.price,
                    ])
                  )}
                </p>
              </div>
              <div className="flex gap-2">
                <Button type="submit" disabled={subSaving} className="rounded-xl">
                  {subSaving ? "Saving…" : "Save subscription"}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  className="rounded-xl"
                  onClick={() => setSubscriptionFormOpen(false)}
                >
                  Cancel
                </Button>
              </div>
            </form>
          ) : (
            <Button
              variant="outline"
              size="sm"
              className="rounded-xl gap-2"
              onClick={() => setSubscriptionFormOpen(true)}
            >
              <Plus className="h-4 w-4" />
              {hasSubscription ? "Update subscription" : "Add subscription"}
            </Button>
          )}
        </CardContent>
      </Card>

      {client.history && client.history.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg">
              <History className="h-5 w-5" />
              History
            </CardTitle>
            <p className="text-sm text-muted-foreground font-normal">
              Changes to client details and subscription
            </p>
          </CardHeader>
          <CardContent>
            <ul className="space-y-2 max-h-64 overflow-y-auto">
              {client.history.map((entry) => (
                <li
                  key={entry.id}
                  className="flex flex-wrap items-baseline gap-2 text-sm py-2 border-b border-border/50 last:border-0"
                >
                  <span className="text-muted-foreground shrink-0">
                    {formatDate(entry.createdAt)}
                  </span>
                  <span>{entry.message}</span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
