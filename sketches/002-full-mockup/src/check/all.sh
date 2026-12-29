#!/bin/sh
# Usage, from the build folder: sh src/check/all.sh <index.html> <shots folder>
set -e
f=$1; o=$2; p=/projects/landing
mkdir -p "$o"
for s in 1440x900 1280x800 768x1024 390x844 1440x900-dark 390x844-dark; do
  node src/check/shot.mjs "$f" "$o" $s "$s-1-signin=/signin" "$s-2-home=/home" "$s-3-chat=$p" "$s-4-thread=$p/design" "$s-5-working=$p/brief" "$s-6-decision=$p/decide"
done
s=1440x900
node src/check/shot.mjs "$f" "$o" $s "$s-home-working=/home@@scroll:0.33" "$s-home-finished=/home@@scroll:1" "$s-chat-history=$p@@scroll:0.33" "$s-result=$p/compare?doc=comparison" "$s-decision-full=$p/decide?view=B" "$s-decided=$p/decide@@[data-choose=A]" "$s-neither=$p/decide?neither=1" "$s-search=/home@@header button:has-text('Search')" "$s-notifications=/home@@[aria-label^=Notifications]" "$s-reconnecting=$p@@[aria-label='Your account']>>[role=menuitem]:has-text('lose')" "$s-empty=/projects/docs"
node src/check/shot.mjs "$f" "$o" 390x844 "390x844-projects=/projects" "390x844-needs=/needs" "390x844-more=/more" "390x844-neither=$p/decide?neither=1"
