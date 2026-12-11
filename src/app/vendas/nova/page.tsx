import { criarVendaAction } from "@/app/actions/vendas";
import { Flash, Topbar } from "@/components/Topbar";
import { VendaForm } from "@/components/VendaForm";
import { requireSession } from "@/lib/auth";

export default async function NovaVendaPage({ searchParams }: { searchParams: Promise<{ erro?: string }> }) {
  const session = await requireSession();
  const { erro } = await searchParams;
  return (
    <div className="ea-shell">
      <Topbar session={session} />
      <main className="dp-main">
        <section className="dp-head"><h2 style={{ color: "var(--ea-blue-900)" }}>Nova pre-venda</h2></section>
        <Flash erro={erro} />
        <VendaForm action={criarVendaAction} submitLabel="Cadastrar pre-venda" />
      </main>
    </div>
  );
}
