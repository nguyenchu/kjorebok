import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { PRICE_AREAS } from "../lib/prices/spot.js";

const settingsSelect = { priceArea: true, fastChargeShare: true, electricityPlan: true } as const;

const updateSettingsSchema = z.object({
  priceArea: z.enum(PRICE_AREAS).nullable().optional(),
  fastChargeShare: z.number().int().min(0).max(100).optional(),
  electricityPlan: z.enum(["SPOT", "NORGESPRIS"]).optional(),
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

    const settings = await prisma.user.update({
      where: { id: userId },
      data: body.data,
      select: settingsSelect,
    });
    return reply.send(settings);
  });
}
