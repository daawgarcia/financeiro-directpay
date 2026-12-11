"use server";

import bcrypt from "bcryptjs";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const novoSchema = z.object({
  name: z.string().trim().min(2, "Nome obrigatorio"),
  username: z.string().trim().toLowerCase().regex(/^[a-z0-9._-]{3,30}$/, "Usuario: 3 a 30 letras minusculas, numeros, ponto ou traco"),
  password: z.string().min(8, "Senha com pelo menos 8 caracteres"),
  role: z.enum(["ADMIN", "FINANCEIRO", "COMERCIAL"]),
});

export async function criarUsuarioAction(formData: FormData) {
  await requireSession(["ADMIN"]);
  const parsed = novoSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) redirect(`/usuarios?erro=${encodeURIComponent(parsed.error.issues.map((i) => i.message).join(" · "))}`);
  const existe = await prisma.user.findUnique({ where: { username: parsed.data.username } });
  if (existe) redirect(`/usuarios?erro=${encodeURIComponent("Usuario ja existe.")}`);
  await prisma.user.create({
    data: { name: parsed.data.name, username: parsed.data.username, role: parsed.data.role, passwordHash: await bcrypt.hash(parsed.data.password, 10) },
  });
  revalidatePath("/usuarios");
  redirect(`/usuarios?ok=${encodeURIComponent("Usuario criado.")}`);
}

export async function alternarAtivoAction(id: string) {
  const session = await requireSession(["ADMIN"]);
  if (id === session.userId) redirect(`/usuarios?erro=${encodeURIComponent("Voce nao pode desativar a si mesmo.")}`);
  const u = await prisma.user.findUnique({ where: { id } });
  if (u) await prisma.user.update({ where: { id }, data: { active: !u.active } });
  revalidatePath("/usuarios");
  redirect("/usuarios");
}

export async function redefinirSenhaAction(id: string, formData: FormData) {
  await requireSession(["ADMIN"]);
  const senha = String(formData.get("password") ?? "");
  if (senha.length < 8) redirect(`/usuarios?erro=${encodeURIComponent("Senha com pelo menos 8 caracteres.")}`);
  await prisma.user.update({ where: { id }, data: { passwordHash: await bcrypt.hash(senha, 10) } });
  redirect(`/usuarios?ok=${encodeURIComponent("Senha redefinida.")}`);
}
