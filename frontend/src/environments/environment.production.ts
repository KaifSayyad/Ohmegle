export const environment = {
  production: true,
  posthogKey: (window as any).__env?.['NG_APP_POSTHOG_PROJECT_TOKEN'] ?? '',
  posthogHost: (window as any).__env?.['NG_APP_POSTHOG_HOST'] ?? '',
};
