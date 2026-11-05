# ==============================================================================
# Ultra-lightweight Dockerfile for ExpenseTracker (PocketBase Go + Web Components)
# Total image size: ~40MB | RAM usage: ~15MB | Zero build dependencies
# ==============================================================================

FROM alpine:3.20

ARG PB_VERSION=0.40.6
ARG TARGETARCH

RUN apk add --no-cache ca-certificates curl unzip python3 sqlite

WORKDIR /pb

# Download PocketBase binary for target architecture
RUN if [ "$TARGETARCH" = "amd64" ]; then \
        ARCH="linux_amd64"; \
    elif [ "$TARGETARCH" = "arm64" ]; then \
        ARCH="linux_arm64"; \
    else \
        ARCH="linux_arm64"; \
    fi && \
    curl -fsSL -o /tmp/pb.zip "https://github.com/pocketbase/pocketbase/releases/download/v${PB_VERSION}/pocketbase_${PB_VERSION}_${ARCH}.zip" && \
    unzip /tmp/pb.zip -d /pb/ && \
    chmod +x /pb/pocketbase && \
    rm /tmp/pb.zip

# Copy Web Component frontend and PocketBase configurations
COPY public/ /pb/pb_public/
COPY pb_migrations/ /pb/pb_migrations/
COPY pb_hooks/ /pb/pb_hooks/

# Prepare persistent data volume mount
RUN mkdir -p /pb/pb_data

EXPOSE 8090

VOLUME /pb/pb_data

CMD ["/pb/pocketbase", "serve", "--http=0.0.0.0:8090", "--dir=/pb/pb_data", "--publicDir=/pb/pb_public", "--migrationsDir=/pb/pb_migrations", "--hooksDir=/pb/pb_hooks"]
