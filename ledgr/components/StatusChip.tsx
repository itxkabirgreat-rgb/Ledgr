import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  Clock,
  ShieldAlert,
  Sparkles,
} from "lucide-react";

type ChipVariant =
  | "confirmed"
  | "disputed"
  | "recorded"
  | "void"
  | "broken"
  | "open"
  | "partial"
  | "kept_on_time"
  | "kept_late"
  | "pending"
  | "new";

interface StatusChipProps {
  variant: ChipVariant;
  label: string;
}

/**
 * Accessible status chip: NEVER uses color alone — always pairs an icon and text.
 */
export function StatusChip({ variant, label }: StatusChipProps) {
  switch (variant) {
    case "disputed":
    case "broken":
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-terracotta/30 bg-terracotta/12 px-2.5 py-0.5 text-xs font-semibold text-terracotta">
          {variant === "disputed" ? (
            <ShieldAlert className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          ) : (
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          )}
          <span>{label}</span>
        </span>
      );

    case "confirmed":
    case "kept_on_time":
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-ink/25 bg-mint px-2.5 py-0.5 text-xs font-semibold text-ink">
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{label}</span>
        </span>
      );

    case "void":
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-border bg-cream px-2.5 py-0.5 text-xs font-semibold text-muted line-through">
          <Ban className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{label}</span>
        </span>
      );

    case "new":
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-gold/50 bg-gold/20 px-2.5 py-0.5 text-xs font-semibold text-text">
          <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{label}</span>
        </span>
      );

    case "pending":
    case "partial":
    case "kept_late":
    case "open":
    case "recorded":
    default:
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-border bg-surface px-2.5 py-0.5 text-xs font-medium text-muted">
          <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{label}</span>
        </span>
      );
  }
}
