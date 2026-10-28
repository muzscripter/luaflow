/**
 * What an admin "reset plan" changes locally.
 *
 * A complimentary plan is always removed. The paid plan row is set back to Free only when
 * Stripe is not the source of that subscription. A live Stripe subscription is left alone:
 * this path never charges and never calls Stripe. Cancel that subscription with the existing
 * cancel action, which waits for Stripe's webhook.
 */
export function planResetDecision(stripeSubscriptionId: string | null): {
  clearComp: true;
  clearPaidPlan: boolean;
} {
  return { clearComp: true, clearPaidPlan: stripeSubscriptionId === null };
}
