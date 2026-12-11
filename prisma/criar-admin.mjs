// Uso (na VPS): docker compose exec -e SENHA='...' app node prisma/criar-admin.mjs
import bcrypt from "bcryptjs";
import { PrismaClient } from "@prisma/client";

const senha = process.env.SENHA ?? process.env.SEED_ADMIN_PASSWORD;
if (!senha || senha.length < 8) {
  console.error("Informe SENHA com pelo menos 8 caracteres.");
  process.exit(1);
}
const prisma = new PrismaClient();
const passwordHash = await bcrypt.hash(senha, 10);
await prisma.user.upsert({
  where: { username: "admin" },
  update: { passwordHash, active: true },
  create: { name: "Administrador", username: "admin", passwordHash, role: "ADMIN" },
});
console.log("Usuario admin pronto.");
await prisma.$disconnect();
