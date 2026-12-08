/**
 * RevenueCat sells Pro in App Store and Google Play and tells us about it
 * with a webhook. The mobile app logs in to RevenueCat with our user id, so
 * `app_user_id` is a User.id. Only the subset of the event we use is typed.
 *
 * https://www.revenuecat.com/docs/integrations/webhooks/event-types-and-fields
 */
export interface RevenueCatEvent {
  type: string;
  app_user_id?: string;
  original_app_user_id?: string;
  aliases?: string[];
  entitlement_ids?: string[] | null;
  expiration_at_ms?: number | null;
}

/** Events after which the user has Pro until `expiration_at_ms`. */
const GRANTS = new Set([
  "INITIAL_PURCHASE",
  "RENEWAL",
  "PRODUCT_CHANGE",
  "UNCANCELLATION",
  "NON_RENEWING_PURCHASE",
  "SUBSCRIPTION_EXTENDED",
  "TEMPORARY_ENTITLEMENT_GRANT",
]);

/** Entitlement in RevenueCat that means Pro. */
export function proEntitlement(): string {
  return process.env.REVENUECAT_ENTITLEMENT || "pro";
}

/** Our user ids the event may belong to, most likely first. */
export function candidateUserIds(event: RevenueCatEvent): string[] {
  const ids = [event.app_user_id, event.original_app_user_id, ...(event.aliases ?? [])];
  return [...new Set(ids.filter((id): id is string => !!id && !id.startsWith("$RCAnonymousID")))];
}

/**
 * The proUntil the event leaves behind, or `undefined` when the event does
 * not change it. A cancellation keeps Pro until the paid period ends, so only
 * EXPIRATION takes it away early.
 */
export function proUntilAfterEvent(
  event: RevenueCatEvent,
  current: Date | null,
  now: Date = new Date(),
): Date | null | undefined {
  const ids = event.entitlement_ids;
  if (ids && ids.length > 0 && !ids.includes(proEntitlement())) return undefined;

  const expiration = typeof event.expiration_at_ms === "number" ? new Date(event.expiration_at_ms) : null;
  if (GRANTS.has(event.type)) {
    // A lifetime purchase has no expiration.
    return expiration ?? new Date("9999-12-31T00:00:00Z");
  }
  if (event.type === "EXPIRATION") {
    const end = expiration && expiration < now ? expiration : now;
    return current && current < end ? current : end;
  }
  return undefined;
}
