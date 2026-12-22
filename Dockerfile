FROM rust:1.86-bookworm AS build
WORKDIR /build
COPY Cargo.toml Cargo.lock ./
COPY src/ ./src/
RUN cargo build --release --locked

FROM debian:bookworm-slim AS runtime
RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates curl \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=build /build/target/release/ratchaburi-childhood-online /usr/local/bin/ratchaburi-childhood-online
COPY docs/ /app/docs/
ENV PORT=10000 STATIC_DIR=/app/docs
EXPOSE 10000
USER 10001:10001
CMD ["/usr/local/bin/ratchaburi-childhood-online"]
