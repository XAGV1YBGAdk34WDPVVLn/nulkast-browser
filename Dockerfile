# NulKast Browser — 100% Dockerized Build, Cross-Compile, Test & Packaging Factory
# Zero toolchains required on WSL2, Linux, or Windows hosts.

FROM rust:1-bookworm AS builder

# Install minimal build & QA tools inside container (Node.js for JS/DOM adversarial tests, Python3 for QA/packaging, sqlite3 dev)
RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates \
    curl \
    git \
    pkg-config \
    libsqlite3-dev \
    python3 \
    nodejs \
    npm \
    zip \
    && rm -rf /var/lib/apt/lists/*

# Install clippy for strict lint QA & cbindgen for generating C FFI header (nulkast_core.h)
RUN rustup component add clippy && cargo install --locked cbindgen

WORKDIR /workspace

# Pre-cache Cargo dependencies when Cargo.toml/Cargo.lock change
COPY Cargo.toml ./
COPY crates/nulkast-core/Cargo.toml crates/nulkast-core/Cargo.toml
COPY crates/nulkast-ffi/Cargo.toml crates/nulkast-ffi/Cargo.toml
COPY crates/nulkast-cli/Cargo.toml crates/nulkast-cli/Cargo.toml

RUN mkdir -p crates/nulkast-core/src crates/nulkast-ffi/src crates/nulkast-cli/src && \
    echo "pub fn _stub() {}" > crates/nulkast-core/src/lib.rs && \
    echo "pub fn _stub() {}" > crates/nulkast-ffi/src/lib.rs && \
    echo "fn main() {}" > crates/nulkast-cli/src/main.rs && \
    cargo fetch

# Copy full workspace
COPY . .

# Default entrypoint keeps container flexible for make targets
CMD ["bash"]
