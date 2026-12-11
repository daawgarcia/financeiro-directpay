import bcrypt from "bcryptjs";
import { PrismaClient, Role } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  const senhaInicial = process.env.SEED_ADMIN_PASSWORD;
  if (!senhaInicial || senhaInicial.length < 8) {
    throw new Error("Defina SEED_ADMIN_PASSWORD (minimo 8 caracteres) para criar o usuario admin.");
  }

  const passwordHash = await bcrypt.hash(senhaInicial, 10);
  await prisma.user.upsert({
    where: { username: "admin" },
    update: {},
    create: { name: "Administrador", username: "admin", passwordHash, role: Role.ADMIN },
  });

  console.log("Usuario admin pronto. Crie os demais usuarios pela tela Usuarios.");
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
