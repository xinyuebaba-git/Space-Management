#!/usr/bin/env bash
# Resolve a desktop symlink so this shortcut works in any checkout directory.
launcher_source="${BASH_SOURCE[0]}"
while [ -h "$launcher_source" ]; do
  launcher_dir="$(cd -P "$(dirname "$launcher_source")" && pwd)"
  launcher_source="$(readlink "$launcher_source")"
  if [[ "$launcher_source" != /* ]]; then
    launcher_source="$launcher_dir/$launcher_source"
  fi
done
launcher_dir="$(cd -P "$(dirname "$launcher_source")" && pwd)"
exec /bin/bash "$launcher_dir/launch-desktop.sh"
