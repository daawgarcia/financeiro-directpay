// Cria o usuario "admin".
// Manual (na VPS): docker compose exec -e SENHA='...' app node prisma/criar-admin.mjs
// Automatico: com ADMIN_SENHA_INICIAL definido, cria o admin no primeiro start (so se ainda nao houver usuarios).
import bcrypt from "bcryptjs";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const inicial = process.env.ADMIN_SENHA_INICIAL;
const senha = process.env.SENHA ?? inicial;

if (!senha) {
  await prisma.$disconnect();
  process.exit(0);
}
if (senha.length < 8) {
  console.error("A senha do admin precisa ter pelo menos 8 caracteres.");
  process.exit(1);
}
if (!process.env.SENHA && (await prisma.user.count()) > 0) {
  await prisma.$disconnect();
  process.exit(0);
}
const passwordHash = await bcrypt.hash(senha, 10);
await prisma.user.upsert({
  where: { username: "admin" },
  update: { passwordHash, active: true },
  create: { name: "Administrador", username: "admin", passwordHash, role: "ADMIN" },
});
console.log("Usuario admin pronto.");
await prisma.$disconnect();
