import type { StatusNota } from "@prisma/client";
import { STATUS_NOTA_LABEL, STATUS_NOTA_TONE } from "@/lib/notas";

export function NotaBadge({ status }: { status: StatusNota }) {
  return <span className={`dp-badge dp-badge-${STATUS_NOTA_TONE[status]}`}>{STATUS_NOTA_LABEL[status]}</span>;
}
