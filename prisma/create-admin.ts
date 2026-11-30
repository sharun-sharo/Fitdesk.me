import { PrismaClient, Role } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

async function main() {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD;
  const name = process.env.ADMIN_NAME?.trim() || "Super Admin";

  if (!email || !password) {
    throw new Error("Set ADMIN_EMAIL and ADMIN_PASSWORD (and optionally ADMIN_NAME).");
  }
  if (password.length < 8) {
    throw new Error("ADMIN_PASSWORD must be at least 8 characters.");
  }

  const hashed = await bcrypt.hash(password, 12);
  const existing = await prisma.user.findUnique({ where: { email } });

  if (existing && existing.role !== Role.SUPER_ADMIN) {
    throw new Error(`A non-admin user already uses ${email}; refusing to modify it.`);
  }

  if (existing) {
    await prisma.user.update({ where: { id: existing.id }, data: { password: hashed, name } });
    console.log(`Updated password for Super Admin: ${email}`);
  } else {
    await prisma.user.create({ data: { name, email, password: hashed, role: Role.SUPER_ADMIN } });
    console.log(`Created Super Admin: ${email}`);
  }
}

main()
  .then(() => prisma.$disconnect())
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    prisma.$disconnect();
    process.exit(1);
  });
