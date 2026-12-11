import Image from "next/image";
import { redirect } from "next/navigation";
import { loginAction } from "@/app/actions/auth";
import { getSession } from "@/lib/auth";
import styles from "./login.module.css";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ erro?: string }> }) {
  if (await getSession()) redirect("/vendas");
  const { erro } = await searchParams;

  return (
    <main className={styles.page}>
      <section className={`ea-card ${styles.panel}`}>
        <Image src="/logo-esthetic-aligner.png" alt="Esthetic Aligner" width={210} height={58} className={styles.logo} priority />
        <div className={styles.titleBlock}>
          <h1>Direct Pay</h1>
          <p>Pre-venda, link de pagamento e nota fiscal.</p>
        </div>
        {erro ? <p className={styles.error}>Usuario ou senha invalidos.</p> : null}
        <form action={loginAction} className={styles.form}>
          <label className={styles.label} htmlFor="username">Usuario</label>
          <input className="ea-field" id="username" name="username" type="text" autoComplete="username" required />
          <label className={styles.label} htmlFor="password">Senha</label>
          <input className="ea-field" id="password" name="password" type="password" autoComplete="current-password" required />
          <button className="ea-button ea-button-primary" type="submit">Entrar</button>
        </form>
      </section>
    </main>
  );
}
