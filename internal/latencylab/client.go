// Package latencylab talks to the Latency Lab personal API
// (https://latencylab.ru/api.html), used here to confirm a suspected block
// from inside Russia with its TSPU check.
package latencylab

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"
)

const BaseURL = "https://console.latencylab.ru"

// The TSPU check is synchronous and takes up to ~90 s on their side.
const tspuTimeout = 2 * time.Minute

type Client struct {
	base string
	key  string
	ua   string
	http *http.Client
}

func New(key, userAgent string) *Client {
	return &Client{base: BaseURL, key: strings.TrimSpace(key), ua: userAgent, http: &http.Client{Timeout: tspuTimeout}}
}

// WithBaseURL points the client at another server, e.g. a fake in tests.
func (c *Client) WithBaseURL(u string) *Client {
	c.base = strings.TrimRight(u, "/")
	return c
}

// Outcome is what a TSPU verdict means for a node suspected of being blocked.
type Outcome string

const (
	// Reachable: the probe got through.
	OutcomeOK Outcome = "ok"
	// The IP is banned, fully or partly, or traffic is cut after ~16 KB.
	OutcomeBlocked Outcome = "blocked"
	// The port is closed, but the IP is not banned: a node or config problem.
	OutcomePortClosed Outcome = "port_closed"
	// The IP does not answer at all, so a ban cannot be told apart.
	OutcomeUnreachable Outcome = "unreachable"
)

// Classify maps a verdict from the API. Per the API docs: ok / ok_small /
// ok_raw / ok_ssh work, ip_blocked / ip_partial / ip_stalled are bans,
// port_closed and unreachable are not bans, everything else is traffic cut
// after ~16 KB.
func Classify(verdict string) Outcome {
	switch {
	case verdict == "ok" || strings.HasPrefix(verdict, "ok_"):
		return OutcomeOK
	case verdict == "port_closed":
		return OutcomePortClosed
	case verdict == "unreachable":
		return OutcomeUnreachable
	default:
		return OutcomeBlocked
	}
}

type TSPUResult struct {
	Host    string  `json:"host"`
	Port    int     `json:"port"`
	Source  string  `json:"source"`
	Verdict string  `json:"verdict"`
	Note    string  `json:"note"`
	Outcome Outcome `json:"outcome"`
}

// TSPU runs the "TSPU ban" check against target (IPv4 or domain) and port.
// sni is optional and used for the TLS probe.
func (c *Client) TSPU(ctx context.Context, target string, port int, sni string) (TSPUResult, error) {
	body := map[string]any{"target": target}
	if port > 0 {
		body["port"] = port
	}
	if sni != "" {
		body["sni"] = sni
	}
	var res struct {
		Host   string `json:"host"`
		Port   int    `json:"port"`
		Source string `json:"source"`
		Result struct {
			Verdict string `json:"verdict"`
			Note    string `json:"note"`
		} `json:"result"`
	}
	if err := c.do(ctx, http.MethodPost, "/api/lab/tspu", body, &res); err != nil {
		return TSPUResult{}, err
	}
	if res.Result.Verdict == "" {
		return TSPUResult{}, errors.New("latency lab: empty verdict")
	}
	return TSPUResult{
		Host: res.Host, Port: res.Port, Source: res.Source,
		Verdict: res.Result.Verdict, Note: res.Result.Note, Outcome: Classify(res.Result.Verdict),
	}, nil
}

// Account is the key owner and the daily request window.
type Account struct {
	Username string   `json:"username"`
	Used     int      `json:"used"`
	Limit    int      `json:"limit"`
	Balance  *float64 `json:"balanceRub,omitempty"`
}

// Account checks the key and reads the request window and balance.
func (c *Client) Account(ctx context.Context) (Account, error) {
	var me struct {
		Username string `json:"username"`
	}
	if err := c.do(ctx, http.MethodGet, "/api/lab/auth/me", nil, &me); err != nil {
		return Account{}, err
	}
	var stats struct {
		Window struct {
			Used  int `json:"used"`
			Limit int `json:"limit"`
		} `json:"window"`
		BalanceRub *float64 `json:"balance_rub"`
	}
	if err := c.do(ctx, http.MethodGet, "/api/lab/account/stats", nil, &stats); err != nil {
		// The key works; statistics are a nice-to-have (503 while the agent is busy).
		return Account{Username: me.Username}, nil
	}
	return Account{Username: me.Username, Used: stats.Window.Used, Limit: stats.Window.Limit, Balance: stats.BalanceRub}, nil
}

// Error is a non-OK answer from the API.
type Error struct {
	Status  int
	Message string
}

func (e *Error) Error() string {
	switch e.Status {
	case http.StatusUnauthorized:
		return "latency lab: invalid API key"
	case http.StatusForbidden:
		return "latency lab: not allowed for this key: " + e.Message
	case http.StatusTooManyRequests:
		return "latency lab: rate limited: " + e.Message
	case http.StatusServiceUnavailable, http.StatusBadGateway:
		return "latency lab: probe agent unavailable: " + e.Message
	}
	return fmt.Sprintf("latency lab: HTTP %d: %s", e.Status, e.Message)
}

func (c *Client) do(ctx context.Context, method, path string, body, out any) error {
	if c.key == "" {
		return errors.New("latency lab: API key is not set")
	}
	var rd io.Reader
	if body != nil {
		b, err := json.Marshal(body)
		if err != nil {
			return err
		}
		rd = bytes.NewReader(b)
	}
	req, err := http.NewRequestWithContext(ctx, method, c.base+path, rd)
	if err != nil {
		return err
	}
	req.Header.Set("Authorization", "Bearer "+c.key)
	req.Header.Set("Accept", "application/json")
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	if c.ua != "" {
		req.Header.Set("User-Agent", c.ua)
	}
	resp, err := c.http.Do(req)
	if err != nil {
		return fmt.Errorf("latency lab: %w", err)
	}
	defer resp.Body.Close()
	raw, err := io.ReadAll(io.LimitReader(resp.Body, 4<<20))
	if err != nil {
		return fmt.Errorf("latency lab: %w", err)
	}

	var env struct {
		OK     bool            `json:"ok"`
		Error  string          `json:"error"`
		Result json.RawMessage `json:"result"`
	}
	if err := json.Unmarshal(raw, &env); err != nil {
		if resp.StatusCode >= 300 {
			return &Error{Status: resp.StatusCode, Message: strings.TrimSpace(truncate(string(raw), 200))}
		}
		return fmt.Errorf("latency lab: bad response: %w", err)
	}
	if resp.StatusCode >= 300 || !env.OK {
		msg := env.Error
		if msg == "" {
			msg = http.StatusText(resp.StatusCode)
		}
		return &Error{Status: resp.StatusCode, Message: msg}
	}
	if out == nil {
		return nil
	}
	if err := json.Unmarshal(env.Result, out); err != nil {
		return fmt.Errorf("latency lab: bad result: %w", err)
	}
	return nil
}

func truncate(s string, n int) string {
	if len(s) <= n {
		return s
	}
	return s[:n] + "…"
}
