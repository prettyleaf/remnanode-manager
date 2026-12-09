package latencylab

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestClassify(t *testing.T) {
	cases := map[string]Outcome{
		"ok": OutcomeOK, "ok_small": OutcomeOK, "ok_ssh": OutcomeOK,
		"ip_blocked": OutcomeBlocked, "ip_partial": OutcomeBlocked, "ip_stalled": OutcomeBlocked,
		"cut_16k": OutcomeBlocked, "port_closed": OutcomePortClosed, "unreachable": OutcomeUnreachable,
	}
	for v, want := range cases {
		if got := Classify(v); got != want {
			t.Errorf("Classify(%q) = %q, want %q", v, got, want)
		}
	}
}

func TestTSPU(t *testing.T) {
	var got map[string]any
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/api/lab/tspu" || r.Header.Get("Authorization") != "Bearer ll_test" {
			t.Errorf("unexpected request %s %s", r.URL.Path, r.Header.Get("Authorization"))
		}
		_ = json.NewDecoder(r.Body).Decode(&got)
		_, _ = w.Write([]byte(`{"ok":true,"result":{"host":"1.2.3.4","port":8443,"source":"wire",
			"result":{"verdict":"ip_blocked","note":"ICMP alive; TCP timeout"},"report_html":"<b>x</b>"}}`))
	}))
	defer srv.Close()

	res, err := New("ll_test", "test").WithBaseURL(srv.URL).TSPU(context.Background(), "1.2.3.4", 8443, "example.com")
	if err != nil {
		t.Fatal(err)
	}
	if res.Verdict != "ip_blocked" || res.Outcome != OutcomeBlocked || res.Port != 8443 || res.Note == "" {
		t.Fatalf("unexpected result %+v", res)
	}
	if got["target"] != "1.2.3.4" || got["port"] != float64(8443) || got["sni"] != "example.com" {
		t.Fatalf("unexpected request body %v", got)
	}
}

func TestErrors(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusUnauthorized)
		_, _ = w.Write([]byte(`{"ok":false,"error":"bad key"}`))
	}))
	defer srv.Close()

	_, err := New("ll_bad", "").WithBaseURL(srv.URL).TSPU(context.Background(), "1.2.3.4", 443, "")
	var apiErr *Error
	if !errors.As(err, &apiErr) || apiErr.Status != http.StatusUnauthorized {
		t.Fatalf("expected a 401 API error, got %v", err)
	}
	if _, err := New("", "").TSPU(context.Background(), "1.2.3.4", 443, ""); err == nil {
		t.Fatal("expected an error without a key")
	}
}
