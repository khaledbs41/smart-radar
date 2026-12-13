import { OrderStatus, RiskLevel } from "@prisma/client";
import { prisma } from "../src/lib/prisma";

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
      status: OrderStatus.PENDING_CONFIRMATION,
      riskScore: 20,
      riskLevel: RiskLevel.LOW,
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
      status: OrderStatus.CONFIRMED,
      riskScore: 45,
      riskLevel: RiskLevel.MEDIUM,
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
      status: OrderStatus.SHIPPED,
      riskScore: 78,
      riskLevel: RiskLevel.HIGH,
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
      update: order,
      create: order,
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
      message: "Follow-up call to verify delivery and COD amount",
    },
  });

  console.log("Seed completed successfully.");
}

main()
  .catch((err) => {
    console.error("Seed error:", err);
    throw err;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });