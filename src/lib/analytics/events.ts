export const ANALYTICS_EVENTS = {
  signup: 'signup',
  cvUploaded: 'cv_uploaded',
  kitGenerated: 'kit_generated',
  feedbackSubmitted: 'feedback_submitted',
  paywallViewed: 'paywall_viewed',
  paid: 'paid',
} as const;

export type AnalyticsEvent = (typeof ANALYTICS_EVENTS)[keyof typeof ANALYTICS_EVENTS];
