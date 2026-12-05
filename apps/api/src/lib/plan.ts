import type { FastifyReply } from "fastify";
import type { PlanName, PlanStatus } from "@kjorebok/shared";
import { prisma } from "./prisma.js";

/**
 * Gratis og Pro. Pro (59 kr/mnd) gives unlimited trips and report downloads;
 * free users get FREE_TRIPS_PER_MONTH trips a month and see the report on
 * screen. Clients learn all of this from GET /plan.
 *
 * Nothing is refused until BILLING_ENFORCED=true: until the apps can sell Pro
 * in the stores, existing users keep everything they have today.
 */

/** Trips a free user can start per calendar month (Norwegian time). */
export const FREE_TRIPS_PER_MONTH = 20;

/** Sent as `code` with HTTP 402; mirrors PRO_REQUIRED in @kjorebok/shared. */
const PRO_REQUIRED = "PRO_REQUIRED";

export type ProFeature = "UNLIMITED_TRIPS" | "REPORT_DOWNLOAD";

export function billingEnforced(): boolean {
  return process.env.BILLING_ENFORCED === "true";
}

export function isProActive(proUntil: Date | null | undefined, now: Date = new Date()): boolean {
  return !!proUntil && proUntil.getTime() > now.getTime();
}

export function planOf(proUntil: Date | null | undefined, now: Date = new Date()): PlanName {
  return isProActive(proUntil, now) ? "PRO" : "FREE";
}

/** Whether a user on this plan may start another trip this month. */
export function canStartTrip(plan: PlanName, tripsThisMonth: number): boolean {
  return plan === "PRO" || tripsThisMonth < FREE_TRIPS_PER_MONTH;
}

/** Start of the calendar month `now` falls in, in Norwegian time, as a UTC instant. */
export function startOfOsloMonth(now: Date = new Date()): Date {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Oslo",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(now);
  const year = Number(parts.find((p) => p.type === "year")!.value);
  const month = Number(parts.find((p) => p.type === "month")!.value);
  // Midnight on the 1st in Oslo is 23:00 or 22:00 UTC the day before.
  const utcMidnight = Date.UTC(year, month - 1, 1);
  return new Date(utcMidnight - osloOffsetMinutes(new Date(utcMidnight)) * 60_000);
}

function osloOffsetMinutes(at: Date): number {
  const name = new Intl.DateTimeFormat("en-US", {
    timeZone: "Europe/Oslo",
    timeZoneName: "shortOffset",
  })
    .formatToParts(at)
    .find((p) => p.type === "timeZoneName")!.value; // "GMT+1" or "GMT+2"
  const match = /GMT([+-]\d+)/.exec(name);
  return match ? Number(match[1]) * 60 : 60;
}

export function proRequiredMessage(feature: ProFeature): string {
  switch (feature) {
    case "UNLIMITED_TRIPS":
      return `Gratisversjonen har ${FREE_TRIPS_PER_MONTH} turer i måneden. Oppgrader til Pro for ubegrenset antall turer.`;
    case "REPORT_DOWNLOAD":
      return "Nedlasting av kjørebok som PDF og CSV krever Pro.";
  }
}

export async function loadPlanStatus(userId: string, now: Date = new Date()): Promise<PlanStatus | null> {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { proUntil: true } });
  if (!user) return null;
  const plan = planOf(user.proUntil, now);
  const tripsThisMonth = await prisma.trip.count({
    where: { userId, startedAt: { gte: startOfOsloMonth(now) } },
  });
  return {
    plan,
    proUntil: user.proUntil?.toISOString() ?? null,
    enforced: billingEnforced(),
    tripsThisMonth,
    tripLimit: plan === "PRO" ? null : FREE_TRIPS_PER_MONTH,
  };
}

/**
 * Sends 402 and returns false when the user may not use `feature`. Always
 * true while billing is not enforced.
 */
export async function requirePro(
  reply: FastifyReply,
  userId: string,
  feature: ProFeature,
  now: Date = new Date(),
): Promise<boolean> {
  if (!billingEnforced()) return true;
  const status = await loadPlanStatus(userId, now);
  if (!status) {
    reply.status(404).send({ error: "User not found" });
    return false;
  }
  const allowed =
    feature === "UNLIMITED_TRIPS" ? canStartTrip(status.plan, status.tripsThisMonth) : status.plan === "PRO";
  if (allowed) return true;
  reply.status(402).send({ error: proRequiredMessage(feature), code: PRO_REQUIRED });
  return false;
}
