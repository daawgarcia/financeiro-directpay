import { criarNotaAction } from "@/app/actions/notas";
import { NotaForm } from "@/components/NotaForm";
import { Flash, Topbar } from "@/components/Topbar";
import { requireSession } from "@/lib/auth";
import { condicoes, operacoes } from "@/lib/notas";

export default async function NovaNotaPage({ searchParams }: { searchParams: Promise<{ erro?: string }> }) {
  const session = await requireSession(["ADMIN", "FINANCEIRO"]);
  const { erro } = await searchParams;
  return (
    <div className="ea-shell">
      <Topbar session={session} />
      <main className="dp-main">
        <h2 style={{ color: "var(--ea-blue-900)" }}>Nova nota fiscal</h2>
        <Flash erro={erro} />
        <NotaForm action={criarNotaAction} operacoes={operacoes()} condicoes={condicoes()} />
      </main>
    </div>
  );
}
