#!/bin/sh
# Build separate, same-origin static bundles using the project's installed tools.
set -eu
case "${1:-}" in
    test) environment=test; release_branch=dev ;;
    production) environment=production; release_branch=main ;;
    *) echo 'Usage: sh deploy/build-admin.sh test|production' >&2; exit 2 ;;
esac
repo_dir=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
cd "$repo_dir"
current_branch=$(git symbolic-ref --quiet --short HEAD 2>/dev/null) || {
    echo "Release build requires a named Git branch: $release_branch" >&2
    exit 2
}
if [ "$current_branch" != "$release_branch" ]; then
    echo "Refusing $environment build from $current_branch; use $release_branch" >&2
    exit 2
fi
npm run typecheck
# Explicit environment values take precedence over local Vite env files.
env VITE_APP_ENV="$environment" \
    VITE_ADMIN_API_BASE_URL= \
    VITE_ADMIN_PROXY_TARGET= \
    VITE_ADMIN_PROXY_ORIGIN= \
    VITE_ADMIN_PROXY_STRIP_SECURE_COOKIE=false \
    npm exec --no -- vite build --mode "$environment" --outDir "dist/$environment"
