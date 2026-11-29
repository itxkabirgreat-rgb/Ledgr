/**
 * Feature flags controlling navigation and route availability.
 * Rule: Navigation must never link to a page that is not built yet.
 * Flip each flag to `true` only in the phase that ships its route.
 */
export const features = {
  // Phase 1 (Foundation) — active
  dashboard: true,
  customers: true,
  settings: true,
  demoMode: true,

  // Phase 2 (Voice Entry F1) — active
  voiceEntry: true,        // /shop/record

  // Phase 3+ — not yet built
  confirmationLink: false, // /c/[token]
  photoImport: false,      // /shop/import
  counterAdvisor: false,   // /api/advisor/[customerId]
  reminders: false,        // /api/reminders/draft
  askLedgr: false,         // /shop/ask
  suppliers: false,        // /shop/suppliers (STRETCH)
} as const;

export type FeatureFlag = keyof typeof features;
