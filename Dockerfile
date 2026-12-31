# -----------------------------------------------------------------------------
# Integration image.
#
# Gladys sandbox constraints ("the sandbox is the defense"):
#   - rootfs mounted READ-ONLY -> never write outside /data
#   - a single writable volume: /data
#   - runs as a non-root user
#   - multi-arch image (linux/amd64 + linux/arm64), see the CI workflow
# -----------------------------------------------------------------------------

FROM node:24-alpine

# dumb-init: handles signals (SIGTERM) correctly for a graceful shutdown.
RUN apk add --no-cache dumb-init

WORKDIR /app

# Install the PROD dependencies first (better build cache).
COPY package.json package-lock.json* ./
# Only two of the DejaVu fonts are used.
RUN (npm ci --omit=dev || npm install --omit=dev) \
  && find node_modules/dejavu-fonts-ttf/ttf -type f \
    ! -name DejaVuSans.ttf ! -name DejaVuSans-Bold.ttf -delete

# Then the integration code.
COPY index.js relais.js ./
COPY src ./src
COPY web ./web
COPY gladys-assistant-integration.json ./

# The only writable location allowed at runtime. Docker creates a new volume
# with the owner of the image's /data, so it must belong to `node`, and before
# VOLUME: changes made to /data after it are discarded. Without this, /data is
# root-owned and the integration cannot write to it.
ENV NODE_ENV=production
RUN mkdir -p /data && chown node:node /data
VOLUME ["/data"]

# Run as an unprivileged user (already present in the node image).
USER node

ENTRYPOINT ["dumb-init", "--"]
# Gladys caps the container at 256 MB: these flags keep the memory low (drawing the
# dashboard images peaked at 250 MB without them, under 100 MB with them).
CMD ["node", "--optimize-for-size", "--max-semi-space-size=1", "--liftoff-only", "index.js"]
