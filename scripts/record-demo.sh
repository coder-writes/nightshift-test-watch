#!/usr/bin/env bash
# The workflow supplies a dedicated, empty Xvfb display.
set -euo pipefail
: "${DISPLAY:?Run this in a dedicated virtual display}"
capture_dir=$(mktemp -d)
export capture_dir
ffmpeg -nostdin -loglevel error -f x11grab -framerate 30 -video_size 1920x1080 \
  -i "$DISPLAY" -c:v libx264 -preset veryfast -crf 16 -pix_fmt yuv420p \
  -movflags +faststart "$capture_dir/live.mp4" &
recorder=$!
trap 'kill -INT "$recorder" 2>/dev/null || true' EXIT

xterm -geometry 110x30+0+0 -fa "DejaVu Sans Mono" -fs 19 \
  -bg '#0d1423' -fg '#e1edf9' -b 18 -e bash -c '
    set -eo pipefail
    printf "NIGHT SHIFT  /  OMEGA RECOVERY TEST\n\n"
    tirion --version
    printf "\n$ npm run verify:resume\n"
    npm run verify:resume 2>&1 | python3 -u scripts/demo_console.py
    touch "$capture_dir/verified"
    sleep 5
  '
kill -INT "$recorder"
wait "$recorder" || test "$?" -eq 255
trap - EXIT
test -f "$capture_dir/verified"
duration=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$capture_dir/live.mp4")
awk -v seconds="$duration" 'BEGIN {exit !(seconds > 0 && seconds <= 180)}' || {
  echo "Recording exceeds the three-minute limit. Review model latency and retry."
  exit 1
}
mv "$capture_dir/live.mp4" live.mp4
