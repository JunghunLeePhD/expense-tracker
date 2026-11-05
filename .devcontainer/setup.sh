#!/bin/bash
set -e

PB_VERSION="0.40.6"
BIN_DIR="$(pwd)/bin"
mkdir -p "$BIN_DIR"

# 1. Detect architecture
ARCH=$(uname -m)
case "$ARCH" in
  x86_64|amd64)
    PB_ARCH="linux_amd64"
    ;;
  aarch64|arm64)
    PB_ARCH="linux_arm64"
    ;;
  *)
    echo "Unsupported architecture: $ARCH, defaulting to linux_amd64"
    PB_ARCH="linux_amd64"
    ;;
esac

# 2. Download PocketBase if not already present
if [ ! -f "$BIN_DIR/pocketbase" ]; then
  echo "Downloading PocketBase v${PB_VERSION} for ${PB_ARCH}..."
  DOWNLOAD_URL="https://github.com/pocketbase/pocketbase/releases/download/v${PB_VERSION}/pocketbase_${PB_VERSION}_${PB_ARCH}.zip"
  curl -fsSL -o /tmp/pb.zip "$DOWNLOAD_URL"
  unzip -o /tmp/pb.zip -d "$BIN_DIR/"
  chmod +x "$BIN_DIR/pocketbase"
  rm -f /tmp/pb.zip
  echo "PocketBase installed successfully into $BIN_DIR/pocketbase"
else
  echo "PocketBase already installed in $BIN_DIR/pocketbase"
fi

# 3. Verify PocketBase version
"$BIN_DIR/pocketbase" --version

echo ""
echo "=========================================================="
echo " ExpenseTracker Dev Container Ready!"
echo ""
echo " Run in dev mode (verbose logs & auto-reload):"
echo "   npm run dev"
echo ""
echo " Run in standard mode:"
echo "   npm start"
echo ""
echo " Open in browser:"
echo "   App:      http://localhost:8193"
echo "   Admin UI: http://localhost:8193/_/"
echo "=========================================================="
echo ""
