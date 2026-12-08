function formatHour(hour: number): string {
  const normalized = ((hour % 24) + 24) % 24;
  const suffix = normalized < 12 ? "AM" : "PM";
  const hour12 = normalized % 12 === 0 ? 12 : normalized % 12;
  return `${hour12}:00 ${suffix}`;
}

/** One-hour slots covering the full day, in 12-hour time. */
export const GROUP_SLOTS: readonly string[] = Array.from({ length: 24 }, (_, hour) => {
  return `${formatHour(hour)} – ${formatHour(hour + 1)}`;
});

const GROUP_SLOT_SET = new Set(GROUP_SLOTS);

export function isGroupSlot(value: string): boolean {
  return GROUP_SLOT_SET.has(value);
}

/** Valid slot, null when cleared, or undefined when the field was not sent. */
export function groupSlotFromBody(value: unknown): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null || value === "" || value === "__none__") return null;
  if (typeof value === "string" && isGroupSlot(value.trim())) return value.trim();
  return undefined;
}

export function groupSlotIsInvalid(value: unknown): boolean {
  if (value === undefined || value === null || value === "" || value === "__none__") return false;
  return typeof value !== "string" || !isGroupSlot(value.trim());
}
