#!/usr/bin/env sh
# Tải 4 font OFL (Google Fonts) vào thư mục $1 (ngoài dự án). Dùng: sh tai-font.sh <thu-muc>
set -e; D="${1:?thu muc}"; mkdir -p "$D"; cd "$D"
B=https://raw.githubusercontent.com/google/fonts/main/ofl
curl -sfL -o Pacifico-Regular.ttf $B/pacifico/Pacifico-Regular.ttf
curl -sfL -o "DancingScript[wght].ttf" "$B/dancingscript/DancingScript%5Bwght%5D.ttf"
curl -sfL -o Charm-Bold.ttf $B/charm/Charm-Bold.ttf
curl -sfL -o Lobster-Regular.ttf $B/lobster/Lobster-Regular.ttf
curl -sfL -o Pattaya-Regular.ttf $B/pattaya/Pattaya-Regular.ttf
echo "Da tai font vao $D"
