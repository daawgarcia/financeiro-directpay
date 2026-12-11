import { alternarAtivoAction, criarUsuarioAction, redefinirSenhaAction } from "@/app/actions/usuarios";
import { Flash, Topbar } from "@/components/Topbar";
import { requireSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const ROLE = { ADMIN: "Admin", FINANCEIRO: "Financeiro", COMERCIAL: "Comercial" } as const;

export default async function UsuariosPage({ searchParams }: { searchParams: Promise<{ ok?: string; erro?: string }> }) {
  const session = await requireSession(["ADMIN"]);
  const flash = await searchParams;
  const users = await prisma.user.findMany({ orderBy: [{ active: "desc" }, { name: "asc" }] });

  return (
    <div className="ea-shell">
      <Topbar session={session} />
      <main className="dp-main">
        <Flash ok={flash.ok} erro={flash.erro} />
        <section className="ea-card dp-section">
          <h2>Novo usuario</h2>
          <form action={criarUsuarioAction} className="dp-filters">
            <input className="ea-field" name="name" placeholder="Nome" required />
            <input className="ea-field" name="username" placeholder="usuario" required />
            <input className="ea-field" name="password" type="password" placeholder="Senha inicial (8+)" required />
            <select className="ea-field" name="role" defaultValue="COMERCIAL">
              <option value="COMERCIAL">Comercial</option>
              <option value="FINANCEIRO">Financeiro</option>
              <option value="ADMIN">Admin</option>
            </select>
            <button className="ea-button ea-button-primary" type="submit">Criar</button>
          </form>
        </section>
        <section className="ea-card dp-section">
          <h2>Usuarios</h2>
          <table className="dp-table">
            <thead><tr><th>Nome</th><th>Usuario</th><th>Perfil</th><th>Situacao</th><th>Senha</th><th></th></tr></thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id}>
                  <td>{u.name}</td>
                  <td>{u.username}</td>
                  <td>{ROLE[u.role]}</td>
                  <td>{u.active ? "Ativo" : "Inativo"}</td>
                  <td>
                    <form action={redefinirSenhaAction.bind(null, u.id)} className="dp-actions">
                      <input className="ea-field" name="password" type="password" placeholder="Nova senha" style={{ width: 150 }} />
                      <button className="ea-button ea-button-secondary" type="submit">Redefinir</button>
                    </form>
                  </td>
                  <td>
                    <form action={alternarAtivoAction.bind(null, u.id)}>
                      <button className="ea-button ea-button-secondary" type="submit">{u.active ? "Desativar" : "Ativar"}</button>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </main>
    </div>
  );
}
