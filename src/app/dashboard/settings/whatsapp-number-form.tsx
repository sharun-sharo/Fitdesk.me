"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";

export function WhatsAppNumberForm({ initialNumber }: { initialNumber: string }) {
  const [number, setNumber] = useState(initialNumber);
  const [saving, setSaving] = useState(false);
  const { toast } = useToast();

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!number.trim()) {
      toast({ title: "Enter a WhatsApp number", variant: "destructive" });
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/dashboard/gym", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ whatsappNumber: number.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast({
          title: data.error || "Could not save WhatsApp number",
          variant: "destructive",
        });
        return;
      }
      setNumber(data.whatsappNumber ?? number.trim());
      toast({ title: "WhatsApp number saved", variant: "success" });
    } catch {
      toast({ title: "Could not save WhatsApp number", variant: "destructive" });
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSave} className="space-y-3 pt-2">
      <div className="grid gap-2">
        <Label htmlFor="whatsappNumber">WhatsApp number</Label>
        <Input
          id="whatsappNumber"
          value={number}
          onChange={(e) => setNumber(e.target.value)}
          placeholder="+91..."
          inputMode="tel"
          autoComplete="tel"
          className="rounded-lg"
        />
        <p className="text-xs text-muted-foreground">
          Messages to clients open in WhatsApp from this number.
        </p>
      </div>
      <Button type="submit" disabled={saving} className="rounded-xl">
        {saving ? "Saving…" : "Save"}
      </Button>
    </form>
  );
}
