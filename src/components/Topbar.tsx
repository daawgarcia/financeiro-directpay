import Image from "next/image";
import Link from "next/link";
import { logoutAction } from "@/app/actions/auth";
import { isFinanceiro, type SessionPayload } from "@/lib/auth";

const ROLE_LABEL = { ADMIN: "Admin", FINANCEIRO: "Financeiro", COMERCIAL: "Comercial" } as const;

export function Topbar({ session }: { session: SessionPayload }) {
  return (
    <header className="ea-topbar">
      <div className="ea-brand">
        <Image src="/logo-esthetic-aligner.png" alt="Esthetic Aligner" width={145} height={40} />
        <span>Direct Pay</span>
      </div>
      <nav className="dp-nav">
        <Link href="/vendas">{isFinanceiro(session.role) ? "Todas as vendas" : "Minhas pre-vendas"}</Link>
        <Link href="/vendas/nova">Nova pre-venda</Link>
        <Link href="/consulta">Consultar NF/boletos</Link>
        {isFinanceiro(session.role) ? <Link href="/notas">Notas fiscais</Link> : null}
        {session.role === "ADMIN" ? <Link href="/usuarios">Usuarios</Link> : null}
        <span className="dp-user">{session.name} · {ROLE_LABEL[session.role]}</span>
        <form action={logoutAction}>
          <button className="ea-button ea-button-secondary" type="submit">Sair</button>
        </form>
      </nav>
    </header>
  );
}

export function Flash({ ok, erro }: { ok?: string; erro?: string }) {
  if (erro) return <p className="dp-alert dp-alert-error">{erro}</p>;
  if (ok) return <p className="dp-alert dp-alert-ok">{ok}</p>;
  return null;
}
