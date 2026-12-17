#!/bin/bash
# "Banter - Play Random" FPP command.
#   $1 = Banter list name, $2 = "Immediately" | "After Current Item"
#
# fppd waits for this script to exit while it runs the command, so the real
# work is handed to a background worker and this returns at once. The worker
# talks to FPP only through its HTTP API (PLUGIN_GUIDELINES 3.2).

: "${FPPDIR:=/opt/fpp}"
. "${FPPDIR}/scripts/common"          # LOGDIR, MEDIADIR
PLUGIN_LOG="${LOGDIR}/plugin-fpp-banter.log"
PLUGIN_DIR="$(cd "$(dirname "$0")/.." && pwd)"

if [ -z "$1" ]; then
    echo "$(date '+%Y-%m-%d %H:%M:%S') [command] no list name given" >> "$PLUGIN_LOG"
    exit 0
fi

nohup /usr/bin/php "${PLUGIN_DIR}/lib/banter-command-worker.php" "$1" "${2:-Immediately}" "${MEDIADIR}" \
    >> "$PLUGIN_LOG" 2>&1 < /dev/null &
exit 0
