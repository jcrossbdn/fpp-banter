#!/bin/bash
# Banter has nothing to do when fppd starts or stops. This script exists so
# the Plugin Manager registers the "Banter - Play Random" command live on
# install (and withdraws it on uninstall) without restarting fppd
# (PLUGIN_GUIDELINES 2.8 / 3.6). It must stay fast: it runs inside fppd's
# start-up and shut-down.
case "$1" in
    --list)
        echo "lifecycle"
        ;;
esac
exit 0
