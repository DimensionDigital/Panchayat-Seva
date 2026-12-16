export type NotificationDisposition = "send" | "skipped_opt_out" | "deferred_window";

export function notificationDisposition(input: {
  optIn: boolean;
  lastInboundAt: Date | null;
  now: Date;
  windowHours: number;
  approvedTemplate: boolean;
}): NotificationDisposition {
  if (!input.optIn) return "skipped_opt_out";
  if (!input.lastInboundAt) return input.approvedTemplate ? "send" : "deferred_window";
  const open = input.now.getTime() - input.lastInboundAt.getTime() <= input.windowHours * 60 * 60 * 1000;
  if (open) return "send";
  return input.approvedTemplate ? "send" : "deferred_window";
}
