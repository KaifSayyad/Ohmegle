#!/bin/sh
set -e

TEMPLATE="/usr/share/nginx/html/env.template.js"
TARGET="/usr/share/nginx/html/env.js"

# Render environment variables into a runtime JS file for the Angular app.
if [ -f "$TEMPLATE" ]; then
  if command -v envsubst >/dev/null 2>&1; then
    envsubst '${GA_MEASUREMENT_ID} ${NG_APP_POSTHOG_PROJECT_TOKEN} ${NG_APP_POSTHOG_HOST} ${GOOGLE_ADSENSE_CLIENT_ID}' < "$TEMPLATE" > "$TARGET"
  else
    cp "$TEMPLATE" "$TARGET"
  fi
  rm -f "$TEMPLATE"
fi
