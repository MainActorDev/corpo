#!/bin/sh
# Usage, from the build folder: sh src/check/shots.sh <index.html> <shots folder>
# Every route at 1440x900 dark. The six busiest also in light, at 768x1024 and at 390x844.
set -e
f=$1; o=$2; p=/projects/landing
mkdir -p "$o"
s=1440x900-dark
node src/check/look.mjs "$f" "$o" $s $s-signin=/signin $s-setup-1-name=/setup "$s-setup-2-model=/setup?step=2" "$s-setup-3-agents=/setup?step=3" "$s-setup-4-project=/setup?step=4@@button:has-text('landing page')" \
  $s-home=/home "$s-home-finished=/home@@scroll:main .overflow-y-auto:1" $s-needs-you=/needs $s-more=/more $s-chat=$p $s-project-empty=/projects/docs "$s-project-new=/projects/new@@button:has-text('one-minute')" \
  $s-thread=$p/form "$s-thread-failed-step=$p/form@@[data-panel] [data-step=s12] button" $s-thread-decision=$p/design $s-thread-stopped=$p/examples $s-thread-brief=$p/brief $s-thread-not-started=$p/page \
  $s-thread-compare=$p/compare $s-thread-faq=$p/faq $s-thread-speed=$p/speed $s-thread-headlines=$p/headlines $s-thread-sections=$p/sections $s-thread-logo=$p/logo $s-thread-audience=$p/audience "$s-thread-file=$p/compare?doc=comparison" \
  $s-decision=$p/decide "$s-decision-made=$p/decide@@[data-choose=A]" "$s-decision-feedback=$p/decide?neither=1" $s-board=$p/board $s-files=$p/files "$s-file=$p/files?doc=comparison" "$s-file-svg=$p/files?doc=logo"
node src/check/look.mjs "$f" "$o" $s $s-company=/company $s-hire=/company/hire $s-agent=/company/engineer $s-agent-designer=/company/designer $s-agent-writer=/company/writer \
  $s-plugins=/plugins $s-plugin=/plugins/video-cutter "$s-plugin-installed=/plugins/video-cutter@@button:has-text('Install')" $s-plugin-asks=/plugins/page-analytics \
  $s-activity=/activity "$s-activity-details=/activity@@[data-event=fail]" \
  $s-settings-profile=/settings/profile $s-settings-company=/settings/company $s-settings-models=/settings/models $s-settings-limits=/settings/limits $s-settings-notifications=/settings/notifications $s-settings-secrets=/settings/secrets $s-settings-appearance=/settings/appearance $s-settings-server=/settings/server \
  "$s-search=/home@@header button:has-text('Search')" "$s-notifications=/home@@[aria-label^=Notifications]" "$s-reconnecting=$p@@[aria-label='Your account']>>[role=menuitem]:has-text('lose')"
for s in 1440x900-light 768x1024-dark 390x844-dark; do
  node src/check/look.mjs "$f" "$o" $s $s-home=/home $s-thread=$p/form $s-board=$p/board $s-files=$p/files $s-company=/company $s-activity=/activity
done
