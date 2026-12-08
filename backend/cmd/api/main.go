package main

import (
	"context"
	"errors"
	"log"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/Jeevamk/seat-booking/backend/internal/api"
	"github.com/Jeevamk/seat-booking/backend/internal/config"
	"github.com/Jeevamk/seat-booking/backend/internal/db"
	"github.com/Jeevamk/seat-booking/backend/internal/store"
)

// How often the background job looks for expired holds.
const expireHoldsEvery = 15 * time.Second

func main() {
	cfg, err := config.Load()
	if err != nil {
		log.Fatal(err)
	}

	// ctx is cancelled when the process is asked to stop
	// (Ctrl+C, or `docker compose down`).
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	pool, err := db.Connect(ctx, cfg.DatabaseURL)
	if err != nil {
		log.Fatal(err)
	}
	defer pool.Close()

	if err := db.Migrate(ctx, pool); err != nil {
		log.Fatal(err)
	}

	st := store.New(pool)
	go expireHoldsLoop(ctx, st)

	server := &http.Server{
		Addr:    ":" + cfg.Port,
		Handler: api.NewRouter(st, cfg.HoldDuration),
		// Drop clients that never finish sending their request headers.
		ReadHeaderTimeout: 5 * time.Second,
	}

	go func() {
		log.Printf("API listening on %s (seat holds last %s)", server.Addr, cfg.HoldDuration)
		if err := server.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			log.Fatal(err)
		}
	}()

	<-ctx.Done() // wait here until we are asked to stop
	log.Println("shutting down")

	// Let requests that are still running finish, for up to 10 seconds.
	shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	if err := server.Shutdown(shutdownCtx); err != nil {
		log.Printf("shutdown: %v", err)
	}
}

// expireHoldsLoop frees the seats of expired holds every few seconds,
// until ctx is cancelled.
func expireHoldsLoop(ctx context.Context, st *store.Store) {
	ticker := time.NewTicker(expireHoldsEvery)
	defer ticker.Stop()

	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			freed, err := st.ExpireHolds(ctx)
			if err != nil {
				log.Printf("expire holds: %v", err)
			} else if freed > 0 {
				log.Printf("released %d seats from expired holds", freed)
			}
		}
	}
}
