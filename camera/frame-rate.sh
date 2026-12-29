#!/bin/sh
# The USB camera can lengthen each exposure to 1/15s, even in 30 fps mode.
# Only change the control for a successful live capture. The pipe also closes
# on server exit, so the setting is restored even if the parent disappears.
command -v v4l2-ctl >/dev/null || exit 0
device=$1
control=exposure_dynamic_framerate
get_value() {
    v4l2-ctl -d "$device" --get-ctrl="$control" 2>/dev/null
}
[ "$(get_value)" = "$control: 1" ] || exit 0
v4l2-ctl -d "$device" --set-ctrl="$control=0" || exit 0
restore_rate() {
    if [ "$(get_value)" = "$control: 0" ]; then
        v4l2-ctl -d "$device" --set-ctrl="$control=1"
    fi
}
trap restore_rate EXIT
trap 'exit 0' HUP INT TERM
read -r done || :
