# Two stages: build the Go binary in a large image that has the Go
# toolchain, then copy only the binary into a small image to run it.

# ---- build ----
FROM golang:1.27-alpine AS build
WORKDIR /src

# Download dependencies first. This layer is cached and only re-runs
# when go.mod or go.sum change, not on every code change.
COPY go.mod go.sum ./
RUN go mod download

COPY . .
# CGO_ENABLED=0 gives a static binary that needs no C libraries at runtime.
# -ldflags="-s -w" strips debug symbols to make the binary smaller.
RUN CGO_ENABLED=0 go build -ldflags="-s -w" -o /out/api ./cmd/api

# ---- run ----
FROM alpine:3.22
# tzdata: show times are scheduled in Asia/Kolkata.
# ca-certificates: needed if the database ever uses TLS.
RUN apk add --no-cache tzdata ca-certificates \
    && adduser -D -H app
COPY --from=build /out/api /usr/local/bin/api

# Do not run as root inside the container.
USER app
ENV PORT=8080
EXPOSE 8080
CMD ["api"]
