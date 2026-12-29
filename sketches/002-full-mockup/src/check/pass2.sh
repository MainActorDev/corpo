#!/bin/sh
# Usage, from the build folder: sh src/check/pass2.sh <index.html> <shots folder>   The screens of pass 2.
set -e
f=$1; o=$2; p=/projects/landing
mkdir -p "$o"
for s in 1440x900 1440x900-dark 390x844; do
  node src/check/shot.mjs "$f" "$o" $s "$s-company=/company" "$s-agent=/company/engineer" "$s-hire=/company/hire" "$s-plugins=/plugins" "$s-plugin=/plugins/video-cutter" "$s-plugin-asks=/plugins/page-analytics" \
    "$s-board=$p/board" "$s-files=$p/files" "$s-file=$p/files?doc=comparison" "$s-new-project=/projects/new@@button:has-text('one-minute')" "$s-activity=/activity" \
    "$s-setup-1=/setup" "$s-setup-2=/setup?step=2" "$s-setup-3=/setup?step=3" "$s-setup-4=/setup?step=4" \
    "$s-settings-profile=/settings/profile" "$s-settings-company=/settings/company" "$s-settings-models=/settings/models" "$s-settings-limits=/settings/limits" "$s-settings-notifications=/settings/notifications" "$s-settings-secrets=/settings/secrets" "$s-settings-appearance=/settings/appearance" "$s-settings-server=/settings/server"
done
node src/check/shot.mjs "$f" "$o" 390x844 "390x844-settings=/settings"
s=768x1024
node src/check/shot.mjs "$f" "$o" $s "$s-company=/company" "$s-plugins=/plugins" "$s-settings=/settings/profile"
node src/check/shot.mjs "$f" "$o" 1440x900-dark "1440x900-dark-settings-appearance=/settings/appearance@@[data-theme=dark]"
