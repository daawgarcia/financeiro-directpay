import { notFound, redirect } from "next/navigation";
import { editarNotaAction } from "@/app/actions/notas";
import { NotaForm } from "@/components/NotaForm";
import { Flash, Topbar } from "@/components/Topbar";
import { requireSession } from "@/lib/auth";
import { condicoes, operacoes, podeEditarNota } from "@/lib/notas";
import { prisma } from "@/lib/prisma";

const br = (n: number) => String(n).replace(".", ",");

export default async function EditarNotaPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ erro?: string }> }) {
  const session = await requireSession(["ADMIN", "FINANCEIRO"]);
  const { id } = await params;
  const { erro } = await searchParams;
  const nota = await prisma.notaAvulsa.findUnique({ where: { id }, include: { itens: { orderBy: { ordem: "asc" } } } });
  if (!nota) notFound();
  if (!podeEditarNota(nota.status)) redirect(`/notas/${id}`);
  return (
    <div className="ea-shell">
      <Topbar session={session} />
      <main className="dp-main">
        <h2 style={{ color: "var(--ea-blue-900)" }}>Editar nota #{nota.numeroInterno}</h2>
        <Flash erro={erro} />
        <NotaForm
          action={editarNotaAction.bind(null, id)}
          operacoes={operacoes()}
          condicoes={condicoes()}
          values={{
            ...nota,
            itens: nota.itens.map((i) => ({
              produto: i.produto,
              descricao: i.descricao ?? "",
              quantidade: br(Number(i.quantidade)),
              valorUnitario: Number(i.valorUnitario).toFixed(2).replace(".", ","),
            })),
          }}
        />
      </main>
    </div>
  );
}
