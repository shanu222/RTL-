#!/usr/bin/env bash
# RTL Command Center — cloud runner setup (Ubuntu 22.04/24.04 on Google Cloud).
# Run once in the server's SSH window:
#   curl -fsSL https://raw.githubusercontent.com/shanu222/RTL-/main/runner/setup-cloud.sh | sudo bash
# Installs Node, Chromium (for browser work), Java + Android SDK (for app builds), the runner, and a service that
# starts it whenever the server boots. Asks your Record Book username and secret code once.
set -euo pipefail
DIR=/opt/rtl-runner
echo "== RTL cloud runner setup =="

apt-get update -y
apt-get install -y curl git unzip zip ca-certificates openjdk-17-jdk-headless ffmpeg python3
if ! command -v node >/dev/null || [ "$(node -v | cut -d. -f1 | tr -d v)" -lt 22 ]; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y nodejs
fi

echo "== Getting the runner =="
rm -rf /tmp/rtl-src && git clone --depth 1 https://github.com/shanu222/RTL-.git /tmp/rtl-src
mkdir -p "$DIR" && cp -r /tmp/rtl-src/runner/. "$DIR"/ && rm -rf /tmp/rtl-src
cd "$DIR" && npm install --no-audit --no-fund
npx -y playwright install --with-deps chromium

echo "== Android SDK (for building apps) =="
export ANDROID_HOME=/opt/android-sdk
if [ ! -x "$ANDROID_HOME/cmdline-tools/latest/bin/sdkmanager" ]; then
  mkdir -p "$ANDROID_HOME/cmdline-tools" && cd /tmp
  curl -fsSLo clt.zip https://dl.google.com/android/repository/commandlinetools-linux-11076708_latest.zip
  unzip -q -o clt.zip && rm -rf "$ANDROID_HOME/cmdline-tools/latest" && mv cmdline-tools "$ANDROID_HOME/cmdline-tools/latest" && rm clt.zip
fi
yes | "$ANDROID_HOME/cmdline-tools/latest/bin/sdkmanager" --licenses >/dev/null || true
"$ANDROID_HOME/cmdline-tools/latest/bin/sdkmanager" "platform-tools" "platforms;android-35" "build-tools;35.0.0" >/dev/null

echo
echo "== Your Record Book =="
read -r -p "Record Book username: " RTL_USER < /dev/tty
read -r -s -p "Secret code (hidden): " RTL_SECRET < /dev/tty; echo
cd "$DIR"
node -e 'const fs=require("fs");const p="config.json";const c=fs.existsSync(p)?JSON.parse(fs.readFileSync(p)):{};c.user=process.argv[1];fs.writeFileSync(p,JSON.stringify(c,null,2))' "$RTL_USER"
umask 077
cat > /etc/rtl-runner.env <<EOF
RTL_CLOUD=1
RTL_SECRET=$RTL_SECRET
ANDROID_HOME=$ANDROID_HOME
ANDROID_SDK_ROOT=$ANDROID_HOME
EOF
chmod 600 /etc/rtl-runner.env

cat > /etc/systemd/system/rtl-runner.service <<EOF
[Unit]
Description=RTL Command Center cloud runner
After=network-online.target
Wants=network-online.target

[Service]
WorkingDirectory=$DIR
EnvironmentFile=/etc/rtl-runner.env
ExecStart=/usr/bin/node runner.mjs
Restart=always
RestartSec=20

[Install]
WantedBy=multi-user.target
EOF
systemctl daemon-reload
systemctl enable --now rtl-runner
sleep 8
echo
journalctl -u rtl-runner -n 15 --no-pager || true
echo
echo "Done. The cloud runner starts whenever this server is on. It works only while your PC runner is off,"
echo "and switches this server off by itself when your PC is back. Live log: sudo journalctl -u rtl-runner -f"
