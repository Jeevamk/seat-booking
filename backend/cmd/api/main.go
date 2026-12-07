package main

import (
	"context"
	"log"
	"net/http"
	"time"

	"github.com/Jeevamk/seat-booking/backend/internal/api"
	"github.com/Jeevamk/seat-booking/backend/internal/config"
	"github.com/Jeevamk/seat-booking/backend/internal/db"
	"github.com/Jeevamk/seat-booking/backend/internal/store"
)

func main() {
	cfg := config.Load()
	ctx := context.Background()

	pool, err := db.Connect(ctx, cfg.DatabaseURL)
	if err != nil {
		log.Fatal(err)
	}
	defer pool.Close()

	if err := db.Migrate(ctx, pool); err != nil {
		log.Fatal(err)
	}

	server := &http.Server{
		Addr:    ":" + cfg.Port,
		Handler: api.NewRouter(store.New(pool)),
		// Drop clients that never finish sending their request headers.
		ReadHeaderTimeout: 5 * time.Second,
	}

	log.Printf("API listening on %s", server.Addr)
	if err := server.ListenAndServe(); err != nil {
		log.Fatal(err)
	}
}
