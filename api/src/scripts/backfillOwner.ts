import { PrismaClient } from "@prisma/client";
const prisma = new PrismaClient();

async function main() {
  const admin = await prisma.user.findFirst({ where: { role: "admin" } });
  if (!admin) throw new Error("No admin found. Run /auth/setup to create admin first.");

  const result = await prisma.consultation.updateMany({
    where: { userId: null },
    data: { userId: admin.id },
  });

  console.log("Backfilled consultations:", result.count);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
