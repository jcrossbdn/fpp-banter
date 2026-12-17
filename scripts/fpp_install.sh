#!/bin/bash
# Banter install. Runs as root from the Plugin Manager on install, Reinstall
# and update, so every step is safe to repeat (PLUGIN_GUIDELINES 2.3).
# No packages needed: Banter is PHP and bash, both already on FPP.

. "${FPPDIR:-/opt/fpp}/scripts/common"      # MEDIADIR, LOGDIR

PLUGIN_DIR="$(cd "$(dirname "$0")/.." && pwd)"
PLUGIN_DATA="${MEDIADIR}/plugindata/fpp-banter"
PLUGIN_LOG="${LOGDIR}/plugin-fpp-banter.log"
OWNER="$(stat -c '%u:%g' "${MEDIADIR}")"   # the web user (fpp) owns the media dir

# Lists, shuffle state and play history. Kept across Reinstall (see uninstall).
mkdir -p "${PLUGIN_DATA}"
chown "${OWNER}" "${PLUGIN_DATA}"
chmod 775 "${PLUGIN_DATA}"

# The one plugin log. Created up front and owned by the web user, because the
# command script runs as root and a root-owned log would lock the web pages out.
touch "${PLUGIN_LOG}"
chown "${OWNER}" "${PLUGIN_LOG}"
chmod 664 "${PLUGIN_LOG}"

chmod 755 "${PLUGIN_DIR}/callbacks.sh" "${PLUGIN_DIR}/commands/banter-play-random.sh"

echo "$(date '+%Y-%m-%d %H:%M:%S') [install] Banter installed" >> "${PLUGIN_LOG}"
exit 0
