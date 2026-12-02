import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { PRICE_AREAS } from "../lib/prices/spot.js";

const settingsSelect = {
  priceArea: true,
  fastChargeShare: true,
  electricityPlan: true,
  homeChargePrice: true,
  employerRate: true,
} as const;

const PLANS_WITH_PRICE = ["FIXED", "SPOT_MARKUP"] as const;

const updateSettingsSchema = z.object({
  priceArea: z.enum(PRICE_AREAS).nullable().optional(),
  fastChargeShare: z.number().int().min(0).max(100).optional(),
  electricityPlan: z.enum(["SPOT", "NORGESPRIS", ...PLANS_WITH_PRICE]).optional(),
  // A påslag can be zero; a whole price over 20 kr/kWh is a typo.
  homeChargePrice: z.number().finite().min(0).max(20).nullable().optional(),
  // kr/km; null goes back to statens sats. Over 20 kr/km is a typo.
  employerRate: z.number().finite().min(0).max(20).nullable().optional(),
});

/** Per-user choices that cost estimates depend on. */
export async function settingsRoutes(app: FastifyInstance) {
  const auth = { onRequest: [(app as any).authenticate] };

  app.get("/settings", auth, async (request, reply) => {
    const userId = (request.user as any).sub;
    const settings = await prisma.user.findUnique({ where: { id: userId }, select: settingsSelect });
    if (!settings) return reply.status(404).send({ error: "User not found" });
    return reply.send(settings);
  });

  app.patch("/settings", auth, async (request, reply) => {
    const userId = (request.user as any).sub;
    const body = updateSettingsSchema.safeParse(request.body);
    if (!body.success) return reply.status(400).send({ error: body.error.flatten() });

    // Check the settings the update leaves behind, so switching to a plan that
    // needs a price without sending one is refused instead of costing nothing.
    const current = await prisma.user.findUnique({ where: { id: userId }, select: settingsSelect });
    if (!current) return reply.status(404).send({ error: "User not found" });
    const plan = body.data.electricityPlan ?? current.electricityPlan;
    const price = body.data.homeChargePrice !== undefined ? body.data.homeChargePrice : current.homeChargePrice;
    if ((PLANS_WITH_PRICE as readonly string[]).includes(plan) && price === null) {
      return reply.status(400).send({ error: "Oppgi prisen per kWh for denne strømavtalen" });
    }

    const settings = await prisma.user.update({
      where: { id: userId },
      data: body.data,
      select: settingsSelect,
    });
    return reply.send(settings);
  });
}
