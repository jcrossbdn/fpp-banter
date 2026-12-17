#!/bin/bash
# Banter uninstall. Safe to run more than once (PLUGIN_GUIDELINES 2.2).
# FPP deletes the plugin directory right after this script.

. "${FPPDIR:-/opt/fpp}/scripts/common"      # MEDIADIR, LOGDIR

# From FPP 10.4 a Reinstall runs this with FPP_PLUGIN_REINSTALL=1: keep the
# lists and play history then. Anything else is a real uninstall (2.12).
if [ "${FPP_PLUGIN_REINSTALL:-0}" != "1" ]; then
    # The scratch playlist the "Banter - Play Random" command writes, removed
    # through FPP's API like it was created (3.4). Harmless if it never existed.
    curl -s -m 5 -o /dev/null -X DELETE "http://127.0.0.1/api/playlist/Banter-Command" || true

    rm -rf "${MEDIADIR}/plugindata/fpp-banter"
    rm -f "${MEDIADIR}/config/plugin.fpp-banter"
fi
exit 0
