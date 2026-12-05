import { timingSafeEqual } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { prisma } from "../lib/prisma.js";
import { loadPlanStatus } from "../lib/plan.js";
import { candidateUserIds, proUntilAfterEvent, type RevenueCatEvent } from "../lib/revenuecat.js";

export async function billingRoutes(app: FastifyInstance) {
  const auth = { onRequest: [(app as any).authenticate] };

  /** The user's plan and how much of the free month is used. */
  app.get("/plan", auth, async (request, reply) => {
    const userId = (request.user as any).sub;
    const status = await loadPlanStatus(userId);
    if (!status) return reply.status(404).send({ error: "User not found" });
    return reply.send(status);
  });

  /**
   * RevenueCat webhook. In RevenueCat, set the Authorization header value to
   * REVENUECAT_WEBHOOK_AUTH. Unknown users and events answer 200 so
   * RevenueCat does not retry what will never succeed.
   */
  app.post("/billing/revenuecat", async (request, reply) => {
    const expected = process.env.REVENUECAT_WEBHOOK_AUTH;
    if (!expected) return reply.status(503).send({ error: "Webhook not configured" });
    if (!sameSecret(request.headers.authorization, expected)) {
      return reply.status(401).send({ error: "Unauthorized" });
    }

    const event = (request.body as { event?: RevenueCatEvent } | undefined)?.event;
    if (!event || typeof event.type !== "string") return reply.status(400).send({ error: "Missing event" });

    const ids = candidateUserIds(event);
    const user = ids.length
      ? await prisma.user.findFirst({ where: { id: { in: ids } }, select: { id: true, proUntil: true } })
      : null;
    if (!user) {
      request.log.warn({ type: event.type }, "RevenueCat event for unknown user");
      return reply.send({ ok: true, ignored: "unknown user" });
    }

    const proUntil = proUntilAfterEvent(event, user.proUntil);
    if (proUntil === undefined) return reply.send({ ok: true, ignored: event.type });

    await prisma.user.update({ where: { id: user.id }, data: { proUntil } });
    request.log.info({ type: event.type, userId: user.id }, "Pro updated from RevenueCat");
    return reply.send({ ok: true });
  });
}

function sameSecret(given: string | undefined, expected: string): boolean {
  if (!given) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}
