// Runtime environment values injected by /docker-entrypoint.d/ scripts inside the Nginx container.
// Placeholders are replaced via envsubst when the container starts.
window.__env = window.__env || {};
window.__env.GA_MEASUREMENT_ID = "${GA_MEASUREMENT_ID}" || "";
window.__env.NG_APP_POSTHOG_PROJECT_TOKEN = "${NG_APP_POSTHOG_PROJECT_TOKEN}" || "";
window.__env.NG_APP_POSTHOG_HOST = "${NG_APP_POSTHOG_HOST}" || "https://app.posthog.com";
window.__env.GOOGLE_ADSENSE_CLIENT_ID = "${GOOGLE_ADSENSE_CLIENT_ID}" || "ca-pub-7967152118784440";

// Mirror values used by inline bootstrappers.
window.GA_MEASUREMENT_ID = window.__env.GA_MEASUREMENT_ID || "";
window.ADSENSE_CLIENT_ID = window.__env.GOOGLE_ADSENSE_CLIENT_ID || "ca-pub-7967152118784440";
