export type SubscriptionStatus =
  | 'free'
  | 'pending'
  | 'authorized'
  | 'cancelled'
  | 'canceled'
  | 'paused'
  | 'failed'
  | 'trial'
  | string;

export interface SubscriptionPlan {
  id: string;
  name: string;
  description: string | null;
  price_ars: number;
  frequency: number;
  frequency_type: string;
}

export interface SubscriptionRecord {
  id: string;
  user_id: string;
  plan_id: string;
  provider: string;
  provider_subscription_id: string | null;
  external_reference: string | null;
  status: SubscriptionStatus;
  checkout_url: string | null;
  start_date: string | null;
  next_payment_date: string | null;
  end_date: string | null;
  access_until?: string | null;
  created_at: string;
  updated_at: string;
}

/**
 * Estado consolidado que devuelve GET /api/subscriptions/me.
 * `plan` y los nuevos campos son opcionales para mantener compatibilidad
 * con la respuesta anterior del backend.
 */
export interface UserSubscriptionState {
  accessPlan: string;
  hasPremiumAccess: boolean;
  accessUntil: string | null;
  status: SubscriptionStatus;
  subscription: SubscriptionRecord | null;
  planDetails: SubscriptionPlan | null;
  trial?: {
    used: boolean;
    available: boolean;
    active: boolean;
    startedAt: string | null;
    expiresAt: string | null;
  };
}

export interface CreateCheckoutResponse {
  subscriptionId: string;
  checkoutUrl: string;
  status: SubscriptionStatus;
}

export interface CancelSubscriptionResponse {
  message: string;
  status: SubscriptionStatus;
  accessUntil?: string | null;
}

export interface SubscriptionApiResponse<T> {
  success: boolean;
  data: T;
  message?: string;
}
