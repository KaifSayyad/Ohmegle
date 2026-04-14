// Runtime environment values injected by /docker-entrypoint.d/ scripts inside the Nginx container.
// Placeholders are replaced via envsubst when the container starts.
window.__env = window.__env || {};
window.__env.GA_MEASUREMENT_ID = "${GA_MEASUREMENT_ID}";
window.__env.NG_APP_POSTHOG_PROJECT_TOKEN = "${NG_APP_POSTHOG_PROJECT_TOKEN}";
window.__env.NG_APP_POSTHOG_HOST = "${NG_APP_POSTHOG_HOST}";

// The GA bootstrap script reads window.GA_MEASUREMENT_ID; mirror the value here.
window.GA_MEASUREMENT_ID = window.__env.GA_MEASUREMENT_ID || "";
