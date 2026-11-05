FROM mcr.microsoft.com/devcontainers/javascript-node:20-bookworm

# Install system utilities
RUN apt-get update && \
    apt-get install -y --no-install-recommends \
        curl \
        unzip \
        ca-certificates \
        git && \
    rm -rf /var/lib/apt/lists/*

WORKDIR /workspace
