package bschek

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"sync"
	"testing"
	"time"
)

func newTest(url string) *Client {
	c := New("bsk_live_test", "test").WithBaseURL(url)
	c.sleep = func(context.Context, time.Duration) error { return nil }
	return c
}

func TestProbeRetriesWithSameKey(t *testing.T) {
	var mu sync.Mutex
	var keys []string
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		mu.Lock()
		defer mu.Unlock()
		if r.URL.Path != "/probe" || r.Header.Get("Authorization") != "Bearer bsk_live_test" {
			t.Errorf("unexpected request %s", r.URL.Path)
		}
		var body map[string]any
		_ = json.NewDecoder(r.Body).Decode(&body)
		if body["dpi"] != "off" || body["target"] != "203.0.113.5:443" {
			t.Errorf("unexpected body %v", body)
		}
		keys = append(keys, r.Header.Get("Idempotency-Key"))
		switch len(keys) {
		case 1:
			// The front cut a long probe: an HTML page, not the API envelope.
			w.WriteHeader(524)
			_, _ = w.Write([]byte("<html>timeout</html>"))
		case 2:
			w.WriteHeader(http.StatusConflict)
			_, _ = w.Write([]byte(`{"error":{"code":"request_in_progress","message":"running","details":{"retryable":false}}}`))
		default:
			_, _ = w.Write([]byte(`{"outcome":"done","cost_credits":200,"by_target":{"203.0.113.5:443":{"by_operator":{
				"mts|цфо|off":{"ok":true,"operator":"mts","region":"ЦФО","tcp_is_tls":true,"tcp":{"ok":false,"received":3,"total":3}},
				"beeline|пфо|off":{"ok":true,"operator":"beeline","region":"ПФО","tcp":{"ok":false,"received":0,"total":3}},
				"t2|юфо|off":{"ok":true,"operator":"t2","region":"ЮФО","dns_fail":true,"tcp":{"ok":false,"received":0,"total":3}}}}},
				"skipped_unavailable":[{"op_key":"yota|уфо|off"}]}`))
		}
	}))
	defer srv.Close()

	units := []string{"beeline|пфо|off", "mts|цфо|off", "t2|юфо|off", "yota|уфо|off"}
	res, err := newTest(srv.URL).Probe(context.Background(), "203.0.113.5:443", units)
	if err != nil {
		t.Fatal(err)
	}
	if len(keys) != 3 || keys[0] == "" || keys[0] != keys[1] || keys[1] != keys[2] {
		t.Fatalf("retries must reuse one Idempotency-Key: %v", keys)
	}
	if res.Measured != 2 || res.Blocked != 1 || res.Cost != 200 || len(res.Skipped) != 1 {
		t.Fatalf("unexpected result %+v", res)
	}
	// Order follows the selection; a TLS-validated unit that got handshakes is reachable.
	if res.Legs[0].Unit != "beeline|пфо|off" || res.Legs[0].Reachable || !res.Legs[1].Reachable || res.Legs[2].Measured {
		t.Fatalf("unexpected legs %+v", res.Legs)
	}
}

func TestErrors(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusPaymentRequired)
		_, _ = w.Write([]byte(`{"error":{"code":"insufficient_credits","message":"no money","details":{"retryable":false}}}`))
	}))
	defer srv.Close()
	_, err := newTest(srv.URL).Probe(context.Background(), "203.0.113.5:443", []string{"mts"})
	var apiErr *Error
	if !errors.As(err, &apiErr) || apiErr.Code != "insufficient_credits" || !apiErr.Permanent() {
		t.Fatalf("expected a permanent insufficient_credits error, got %v", err)
	}
	if _, err := New("bsk", "").Probe(context.Background(), "x:1", nil); err == nil {
		t.Fatal("expected an error without units")
	}
}

func TestUnitsAndAccount(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/operators":
			if r.URL.Query().Get("dpi") != "off" {
				t.Errorf("units must be listed without the whitelist: %s", r.URL.RawQuery)
			}
			_, _ = w.Write([]byte(`{"units":[{"op_key":"mts|цфо|off","operator":"mts","name":"МТС","region":"ЦФО","dpi":"off","channel_state":"DPI_OFF","probeable":true}],"n_units":1}`))
		case "/account":
			_, _ = w.Write([]byte(`{"balance_credits":1000,"bonus_credits":50,"balance_total":1050,"tier":"bronze"}`))
		}
	}))
	defer srv.Close()
	c := newTest(srv.URL)
	units, err := c.Units(context.Background())
	if err != nil || len(units) != 1 || units[0].Key != "mts|цфо|off" || !units[0].Probeable {
		t.Fatalf("units: %+v %v", units, err)
	}
	acc, err := c.Account(context.Background())
	if err != nil || acc.BalanceCredits != 1050 || acc.Tier != "bronze" {
		t.Fatalf("account: %+v %v", acc, err)
	}
}
