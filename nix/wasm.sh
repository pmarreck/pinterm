# Run by the wasm derivation, independently of the Pages assets.
set -euo pipefail
root=$PWD
jobs="${PINTERM_ROC_JOBS:-4}"
work="$root/out/web-work"
mkdir -p "$work/web/platform/targets/wasm32"
cp -r "$root/src" "$work/"
cp "$root"/web/platform/*.roc "$root/web/platform/host_web.c" "$work/web/platform/"

"$PINTERM_ROC" check "$work/src/web_main.roc" --no-cache --jobs="$jobs"
bash "$root/tools/roc-glue" "$work/web/platform"
zig cc -target wasm32-freestanding -O2 -std=c11 -Wall -Wextra -Werror \
	-c "$work/web/platform/host_web.c" -o "$work/web/platform/targets/wasm32/host.wasm"
"$PINTERM_ROC" build "$work/src/web_main.roc" --target=wasm32 --opt=speed \
	--jobs="$jobs" --no-cache --output="$work/pinterm.wasm"
install -Dm644 "$work/pinterm.wasm" "$out/pinterm.wasm"
