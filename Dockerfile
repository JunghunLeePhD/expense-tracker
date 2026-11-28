# ==============================================================================
# Ultra-lightweight Dockerfile for ExpenseTracker (PocketBase Go + Web Components)
# Total image size: ~40MB | RAM usage: ~15MB | Zero build dependencies
# ==============================================================================

FROM alpine:3.20

ARG PB_VERSION=0.40.6
ARG TARGETARCH

RUN apk add --no-cache ca-certificates curl unzip python3 sqlite

WORKDIR /pb

# Copy local binaries if provided in build context (for air-gapped / offline builds)
COPY bin/ /tmp/local_bin/

# Install PocketBase binary: use local binary if present, or download with DNS & mirror fallbacks
RUN (echo "nameserver 8.8.8.8" >> /etc/resolv.conf 2>/dev/null || true) && \
    (echo "nameserver 1.1.1.1" >> /etc/resolv.conf 2>/dev/null || true) && \
    (echo "nameserver 168.126.63.1" >> /etc/resolv.conf 2>/dev/null || true) && \
    if [ "$TARGETARCH" = "amd64" ]; then \
        ARCH="linux_amd64"; \
    elif [ "$TARGETARCH" = "arm64" ]; then \
        ARCH="linux_arm64"; \
    elif [ "$(uname -m)" = "x86_64" ]; then \
        ARCH="linux_amd64"; \
    else \
        ARCH="linux_arm64"; \
    fi && \
    INSTALLED=0 && \
    if [ -f "/tmp/local_bin/pocketbase_${ARCH}.zip" ]; then \
        echo "==> Using bundled binary zip: /tmp/local_bin/pocketbase_${ARCH}.zip" && \
        unzip -q "/tmp/local_bin/pocketbase_${ARCH}.zip" -d /pb/ && \
        INSTALLED=1; \
    elif [ -f "/tmp/local_bin/pocketbase_${PB_VERSION}_${ARCH}.zip" ]; then \
        echo "==> Using bundled binary zip: /tmp/local_bin/pocketbase_${PB_VERSION}_${ARCH}.zip" && \
        unzip -q "/tmp/local_bin/pocketbase_${PB_VERSION}_${ARCH}.zip" -d /pb/ && \
        INSTALLED=1; \
    elif [ -f "/tmp/local_bin/pocketbase_${ARCH}" ]; then \
        echo "==> Using local binary: /tmp/local_bin/pocketbase_${ARCH}" && \
        cp "/tmp/local_bin/pocketbase_${ARCH}" /pb/pocketbase && \
        INSTALLED=1; \
    elif [ -f "/tmp/local_bin/pocketbase" ]; then \
        echo "==> Using local binary: /tmp/local_bin/pocketbase" && \
        cp "/tmp/local_bin/pocketbase" /pb/pocketbase && \
        INSTALLED=1; \
    elif [ -f "/tmp/local_bin/pocketbase.zip" ]; then \
        echo "==> Using local zip: /tmp/local_bin/pocketbase.zip" && \
        unzip -q "/tmp/local_bin/pocketbase.zip" -d /pb/ && \
        INSTALLED=1; \
    fi && \
    if [ "$INSTALLED" -ne 1 ]; then \
        FILENAME="pocketbase_${PB_VERSION}_${ARCH}.zip" && \
        URLS="\
https://github.com/pocketbase/pocketbase/releases/download/v${PB_VERSION}/${FILENAME} \
https://ghproxy.net/https://github.com/pocketbase/pocketbase/releases/download/v${PB_VERSION}/${FILENAME} \
https://mirror.ghproxy.com/https://github.com/pocketbase/pocketbase/releases/download/v${PB_VERSION}/${FILENAME} \
https://github.moeyy.xyz/https://github.com/pocketbase/pocketbase/releases/download/v${PB_VERSION}/${FILENAME} \
" && \
        for url in $URLS; do \
            echo "==> Trying to download PocketBase (${ARCH}) from: $url" && \
            if curl -fsSL --connect-timeout 15 --max-time 180 --retry 3 --retry-delay 2 -o /tmp/pb.zip "$url"; then \
                if unzip -t /tmp/pb.zip >/dev/null 2>&1; then \
                    echo "==> Successfully downloaded and verified $FILENAME" && \
                    unzip /tmp/pb.zip -d /pb/ && \
                    INSTALLED=1 && break; \
                else \
                    echo "==> Downloaded file was incomplete/corrupted, trying next mirror..." && \
                    rm -f /tmp/pb.zip; \
                fi; \
            else \
                echo "==> Mirror connection failed, trying next fallback..."; \
            fi; \
        done; \
    fi && \
    if [ "$INSTALLED" -ne 1 ]; then \
        echo "ERROR: Failed to obtain PocketBase binary." && exit 1; \
    fi && \
    chmod +x /pb/pocketbase && \
    rm -rf /tmp/pb.zip /tmp/local_bin

# Copy Web Component frontend and PocketBase configurations
COPY public/ /pb/pb_public/
COPY pb_migrations/ /pb/pb_migrations/
COPY pb_hooks/ /pb/pb_hooks/
COPY updates/ /pb/updates/

# Prepare persistent data volume mount
RUN mkdir -p /pb/pb_data

EXPOSE 8090

VOLUME /pb/pb_data

CMD ["/pb/pocketbase", "serve", "--http=0.0.0.0:8090", "--dir=/pb/pb_data", "--publicDir=/pb/pb_public", "--migrationsDir=/pb/pb_migrations", "--hooksDir=/pb/pb_hooks"]
