import type { StatusVenda } from "@prisma/client";
import { STATUS_LABEL, STATUS_TONE } from "@/lib/status";

export function StatusBadge({ status }: { status: StatusVenda }) {
  return <span className={`dp-badge dp-badge-${STATUS_TONE[status]}`}>{STATUS_LABEL[status]}</span>;
}
