import { notFound, redirect } from "next/navigation";
import { atualizarVendaAction } from "@/app/actions/vendas";
import { Flash, Topbar } from "@/components/Topbar";
import { VendaForm } from "@/components/VendaForm";
import { isFinanceiro, requireSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { podeEditarDados } from "@/lib/status";

export default async function EditarVendaPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ erro?: string }>;
}) {
  const session = await requireSession();
  const { id } = await params;
  const { erro } = await searchParams;
  const venda = await prisma.venda.findUnique({ where: { id } });
  if (!venda) notFound();
  if (!isFinanceiro(session.role) && venda.createdById !== session.userId) redirect("/vendas");
  if (!podeEditarDados(venda.status)) redirect(`/vendas/${id}`);

  return (
    <div className="ea-shell">
      <Topbar session={session} />
      <main className="dp-main">
        <section className="dp-head"><h2 style={{ color: "var(--ea-blue-900)" }}>Editar caso {venda.numeroCaixa}</h2></section>
        {venda.status !== "PRE_VENDA" ? <p className="dp-alert dp-alert-warn">O link ja foi gerado: valor e forma de pagamento nao serao alterados.</p> : null}
        <Flash erro={erro} />
        <VendaForm
          action={atualizarVendaAction.bind(null, id)}
          submitLabel="Salvar"
          values={{ ...venda, valor: Number(venda.valor).toFixed(2).replace(".", ",") }}
        />
      </main>
    </div>
  );
}
