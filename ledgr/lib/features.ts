/**
 * Feature flags controlling navigation and route availability.
 * Rule: Navigation must never link to a page that is not built yet.
 * F6 (suppliers) is STRETCH and intentionally left false (not built, zero dead links).
 */
export const features = {
  // Phase 1 (Foundation) — active
  dashboard: true,
  customers: true,
  settings: true,
  demoMode: true,

  // Phase 2 (Voice Entry F1) — active
  voiceEntry: true,        // /shop/record

  // Phase 3 Part A (Trust Layer: F3, F5, F2) — active
  confirmationLink: true,  // /c/[token] & /api/confirm/*
  counterAdvisor: true,    // /api/advisor/[customerId]
  reminders: true,         // /api/reminders/draft

  // Phase 4 Part B (Intelligence: F4, F7) — active
  photoImport: true,       // /shop/import
  askLedgr: true,          // /shop/ask

  // STRETCH — intentionally excluded so zero dead links exist
  suppliers: false,        // /shop/suppliers
} as const;

export type FeatureFlag = keyof typeof features;
