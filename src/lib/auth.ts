import { jwtVerify, SignJWT } from "jose";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

export type Role = "ADMIN" | "FINANCEIRO" | "COMERCIAL";

export type SessionPayload = {
  userId: string;
  name: string;
  username: string;
  role: Role;
};

const SESSION_COOKIE = "ea_directpay_session";
const SESSION_DURATION_SECONDS = 60 * 60 * 12;

function getJwtSecret() {
  const value = process.env.AUTH_SECRET;
  if (!value) {
    if (process.env.NODE_ENV === "production") {
      throw new Error("AUTH_SECRET nao configurado.");
    }
    return new TextEncoder().encode("dev-secret-directpay");
  }
  return new TextEncoder().encode(value);
}

export async function createSession(payload: SessionPayload) {
  const token = await new SignJWT(payload)
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${SESSION_DURATION_SECONDS}s`)
    .sign(getJwtSecret());

  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: SESSION_DURATION_SECONDS,
    path: "/",
  });
}

export async function clearSession() {
  const cookieStore = await cookies();
  cookieStore.delete(SESSION_COOKIE);
}

export async function getSession(): Promise<SessionPayload | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  try {
    const result = await jwtVerify<SessionPayload>(token, getJwtSecret());
    return result.payload;
  } catch {
    return null;
  }
}

/** Financeiro e Admin enxergam tudo; Comercial so a propria pre-venda. */
export function isFinanceiro(role: Role) {
  return role === "FINANCEIRO" || role === "ADMIN";
}

export async function requireSession(allowed?: Role[]) {
  const session = await getSession();
  if (!session) redirect("/login");
  if (allowed && !allowed.includes(session.role)) redirect("/vendas");
  return session;
}
