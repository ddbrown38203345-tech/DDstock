#!/usr/bin/env bash
# 幫雲端環境（GitHub、Codex）裝好檢查畫面要用的瀏覽器和字型。只給用完就丟的 Linux 主機用，自己的電腦不要跑
# 用法：bash tools/setup.sh            只裝 Chromium
#       bash tools/setup.sh webkit     再加裝 iPhone 用的瀏覽器核心
set -euo pipefail
root=$([ "$(id -u)" = 0 ] || echo sudo)
npm install --no-save playwright@1.63.0
npx playwright install --with-deps chromium "$@"
# 主機預設的 DejaVu 比手機的字寬兩成，會誤報「字超出框」。換成寬度和手機接近的 Inter
$root apt-get install -y fonts-inter
mkdir -p ~/.config/fontconfig/conf.d
cat > ~/.config/fontconfig/conf.d/60-ddstock.conf <<'X'
<?xml version="1.0"?>
<!DOCTYPE fontconfig SYSTEM "fonts.dtd">
<fontconfig>
  <alias binding="same"><family>system-ui</family><prefer><family>Inter</family></prefer></alias>
  <alias binding="same"><family>sans-serif</family><prefer><family>Inter</family></prefer></alias>
</fontconfig>
X
fc-cache -f
fc-match system-ui
