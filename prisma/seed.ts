import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  const merchant = await prisma.merchant.upsert({
    where: { email: "demo@smartradar.dz" },
    update: {},
    create: {
      id: "merchant-radar-demo",
      storeName: "Smart Radar Store",
      phone: "0550123456",
      email: "demo@smartradar.dz",
      planName: "PRO",
    },
  });

  const ordersData = [
    {
      id: "ord-dz-1001",
      merchantId: merchant.id,
      customerName: "Amine Benali",
      customerPhone: "0661223344",
      wilayaCode: "41",
      wilayaName: "Souk Ahras",
      communeName: "El Haddada",
      productName: "Wireless Earbuds + Smart Watch",
      productSummary: "Wireless Earbuds + Smart Watch",
      unitPriceDzd: 6800,
      totalAmountDzd: 6800,
      status: "PENDING_CONFIRMATION" as const,
      riskScore: 20,
      riskLevel: "LOW" as const,
      trackingCode: "ZR-41001",
      carrierName: "ZR Express",
      confirmationNotes: "Initial contact pending",
      recoveryAttempts: 0,
    },
    {
      id: "ord-dz-1002",
      merchantId: merchant.id,
      customerName: "Sara Mansouri",
      customerPhone: "0770998811",
      wilayaCode: "16",
      wilayaName: "Algiers",
      communeName: "Bab Ezzouar",
      productName: "Skincare Set",
      productSummary: "Skincare Set",
      unitPriceDzd: 9500,
      totalAmountDzd: 9500,
      status: "CONFIRMED" as const,
      riskScore: 45,
      riskLevel: "MEDIUM" as const,
      trackingCode: "YL-16042",
      carrierName: "Yalidine",
      confirmationNotes: "Confirmed for stop desk",
      recoveryAttempts: 1,
      lastFollowUpAt: new Date(),
    },
    {
      id: "ord-dz-1003",
      merchantId: merchant.id,
      customerName: "Yacine Kahoul",
      customerPhone: "0554887766",
      wilayaCode: "23",
      wilayaName: "Annaba",
      communeName: "El Bouni",
      productName: "Sports Backpack",
      productSummary: "Sports Backpack",
      unitPriceDzd: 12400,
      totalAmountDzd: 12400,
      status: "SHIPPED" as const,
      riskScore: 78,
      riskLevel: "HIGH" as const,
      trackingCode: "ND-23019",
      carrierName: "Noest",
      confirmationNotes: "High value order under follow-up",
      recoveryAttempts: 2,
      lastFollowUpAt: new Date(),
    },
  ];

  for (const order of ordersData) {
    await prisma.order.upsert({
      where: { id: order.id },
      update: order as never,
      create: order as never,
    });
  }

  await prisma.recoveryLog.upsert({
    where: { id: "rec-log-1003" },
    update: {},
    create: {
      id: "rec-log-1003",
      orderId: "ord-dz-1003",
      channel: "PHONE",
      outcome: "FOLLOW_UP_SENT",
      actionNote: "Follow-up call to verify delivery and COD amount",
    } as never,
  });

  console.log("Seed completed successfully.");
}

main()
  .catch((err) => {
    console.error("Seed error:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });