#!/bin/sh
# Starts the controller when you log in to the desktop, using an XDG autostart entry (KDE, GNOME, XFCE, ...).
# Usage: scripts/autostart.sh          add the entry
#        scripts/autostart.sh --remove remove it
set -eu

repo=$(cd "$(dirname "$0")/.." && pwd)
entry="${XDG_CONFIG_HOME:-$HOME/.config}/autostart/smtav-camera-controller.desktop"

if [ "${1:-}" = "--remove" ]; then
    rm -f "$entry"
    echo "Removed $entry"
    exit 0
fi

if [ "$(uname -s)" != "Linux" ]; then
    echo "Autostart is only supported on Linux desktops." >&2
    exit 1
fi

# Login sessions often have a shorter PATH than your terminal (e.g. nvm), so store node's full path.
node=$(command -v node || true)
if [ -z "$node" ]; then
    echo "node was not found on your PATH." >&2
    exit 1
fi

case "$repo$node" in
    *[\'\"\\\$\`%]*)
        echo "The project path or node path contains a quote, \$, \\, \` or % character, which an autostart entry can't hold. Move the project and try again." >&2
        exit 1
        ;;
esac

if [ ! -f "$repo/cameras.js" ]; then
    echo "Run \`npm start\` once to set up your cameras before enabling autostart." >&2
    exit 1
fi

mkdir -p "$(dirname "$entry")"
cat > "$entry" <<EOF
[Desktop Entry]
Type=Application
Name=SMTAV Camera Controller
Comment=Control PTZ cameras with a game controller
Exec=/bin/sh -c "cd '$repo' && exec '$node' index.js > controller.log 2>&1"
Terminal=false
X-GNOME-Autostart-enabled=true
EOF

echo "Added $entry"
echo "The controller will start the next time you log in. Each run's output replaces $repo/controller.log"
echo "To undo this, run: npm run autostart -- --remove"
