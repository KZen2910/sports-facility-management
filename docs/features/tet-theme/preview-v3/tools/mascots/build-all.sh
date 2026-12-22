#!/usr/bin/env bash
# Dựng lại toàn bộ nhân vật v3 rồi tối ưu bằng svgo và in dung lượng gzip.
# Cần: python (numpy, scipy, pillow, vtracer, fonttools – cài --user), node (npx svgo).
# SRC_DIR: thư mục ảnh Canva AI 1600x1600 tên <tu-the>.png (không lưu trong repo).
#  - de-om-mai.png: vector hoá + finish_om_mai.py (nhụy hoa, khung), tách đầu dùng chung cho compose.py
#  - <tu-the>.png khác: tư thế đứng ép cao nhân vật 557 (= Dê ôm mai); tư thế ngồi dùng tỉ lệ 0,3664
#    (cùng cỡ đầu Dê ôm mai); khung chung
#    (tâm áo x=180, chân y=572, cao 600)
#  - lan-mua.png: Lân múa cho Hero Tối, cao 500 (trần 8 KB gzip)
#  - tư thế chưa có ảnh AI: vẽ bằng compose.py
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
OUT=$(cd "$HERE/../../mascots" && pwd)
ALL="de-chap-tay de-trao-li-xi de-ngo-ngac de-gio-cau-doi de-canh-bep de-nho-64 rai-ca-cau-doi rai-ca-li-xi rai-ca-canh-dao lan-mua"
SCALE=0.3664
W=$(mktemp -d)
COMPOSE=()
for n in $ALL; do
  if [[ -n "${SRC_DIR:-}" && -f "$SRC_DIR/$n.png" ]]; then
    case $n in rai-ca-*) COAT=vang-kim,vang-nhu ;; *) COAT=do-son,do-tham ;; esac
    case $n in de-canh-bep) SIZE="--scale $SCALE" ;; lan-mua) SIZE="--fit 500" ;; *) SIZE="--fit 557" ;; esac
    # Lân: gộp về ít màu (mặt vẽ lại trong overlay.py) và toạ độ nguyên (svgo -p 0) để <= 8 KB
    EXTRA=(); SPK=12
    [[ $n == lan-mua ]] && { SPK=6; EXTRA=(--exclude vang-mo,tai-hong,ma-hong,long-sang,long-toi,rai-long,rai-long-toi,rai-kem,la,la-sang,cam,nau-go,muc,do-bong,hong-dao,trang); }
    # cành đào: cánh hoa về một màu hồng đào (trừ vùng má)
    R=">hong-dao"; M="tai-hong$R,ma-hong$R,cam$R"
    [[ $n == rai-ca-canh-dao ]] && EXTRA=(--remap "660,690,1290,1050:$M;880,480,1290,690:$M;1095,390,1290,480:$M;1095,390,1290,700:long-toi>la,long>la,rai-kem$R,trang-nga$R,trang$R,nga-bong$R")
    python -P -E "$HERE/vectorize.py" "$SRC_DIR/$n.png" "$W/$n.svg" $SIZE --speckle $SPK "${EXTRA[@]}" --frame $COAT
    [[ -f "$HERE/overlay.py" ]] && python -P -E "$HERE/overlay.py" "$n" "$W/$n.svg"
    cp "$W/$n.svg" "$OUT/$n.svg"
  else
    COMPOSE+=("$n")
  fi
done
if [[ -n "${SRC_DIR:-}" && -f "$SRC_DIR/de-om-mai.png" && "${REBUILD_OM_MAI:-}" == 1 ]]; then
  python -P -E "$HERE/head_crop.py" "$SRC_DIR/de-om-mai.png" "$W/head.png"
  python -P -E "$HERE/vectorize.py" "$W/head.png" "$W/head.svg" --height 360 --speckle 6
  npx --yes svgo --multipass -p 1 -i "$W/head.svg" -o "$HERE/parts/de-dau.svg" >/dev/null
  WORK=$W bash "$HERE/build.sh" de-om-mai "$SRC_DIR/de-om-mai.png" 600 12
  python -P -E "$HERE/finish_om_mai.py" "$OUT/de-om-mai.svg"
fi
((${#COMPOSE[@]})) && python -P -E "$HERE/compose.py" "${COMPOSE[@]}"
for f in "$OUT"/*.svg; do
  n=$(basename "$f" .svg)
  P=1; [[ $n == lan-mua ]] && P=0
  npx --yes svgo --multipass -p $P -i "$f" -o "$f" >/dev/null
  printf '%-18s %6s B  gzip %5s B\n' "$n" "$(wc -c < "$f")" "$(gzip -9 -c "$f" | wc -c)"
done
# bảng dung lượng cho sheet.html
{ printf 'window.MASCOT_SIZES = {'; for f in "$OUT"/*.svg; do printf '"%s": %s, ' "$(basename "$f" .svg)" "$(gzip -9 -c "$f" | wc -c)"; done; printf '};\n'; } > "$OUT/sizes.js"
