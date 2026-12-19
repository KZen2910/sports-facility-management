#!/usr/bin/env bash
# Dựng 1 tư thế: PNG (Canva AI) -> SVG sạch trong mascots/.
# Chạy: bash build.sh <ten-file-khong-duoi> <in.png> [height] [speckle] [exclude]
set -euo pipefail
NAME=$1; SRC=$2; H=${3:-640}; SPECKLE=${4:-6}; EXC=${5:-}
HERE=$(cd "$(dirname "$0")" && pwd)
ROOT=$(cd "$HERE/../.." && pwd)            # preview-v3
WORK=${WORK:-$(mktemp -d)}
python -P -E "$HERE/vectorize.py" "$SRC" "$WORK/$NAME.raw.svg" --height "$H" --speckle "$SPECKLE" --exclude "$EXC"
npx --yes svgo --multipass -p 1 -i "$WORK/$NAME.raw.svg" -o "$ROOT/mascots/$NAME.svg" >/dev/null
echo "$NAME: $(wc -c < "$ROOT/mascots/$NAME.svg") B, gzip $(gzip -9 -c "$ROOT/mascots/$NAME.svg" | wc -c) B"
