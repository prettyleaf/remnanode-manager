// Package bschek talks to the bschekbot API v1 (https://bsbord.com/v1), used
// to confirm a suspected block with TCP probes from Russian mobile operators.
//
// A probe runs through "units": operator × federal district × whitelist
// state, keyed like "mts|цфо|off". Every unit is a separate paid check.
package bschek

import (
	"bytes"
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"slices"
	"strings"
	"time"
)

const BaseURL = "https://bsbord.com/v1"

const (
	// The front cuts a synchronous probe after ~100 s with HTTP 524 while
	// the probe keeps running; the same request with the same
	// Idempotency-Key then returns its result without a second charge.
	requestTimeout = 110 * time.Second
	pollEvery      = 5 * time.Second
	// DPI mode for every call: units without the operator whitelist, i.e.
	// the ordinary mobile internet behind TSPU.
	dpiMode = "off"
)

type Client struct {
	base  string
	key   string
	ua    string
	http  *http.Client
	sleep func(context.Context, time.Duration) error
}

func New(key, userAgent string) *Client {
	return &Client{base: BaseURL, key: strings.TrimSpace(key), ua: userAgent, http: &http.Client{Timeout: requestTimeout}, sleep: sleepCtx}
}

// WithBaseURL points the client at another server, e.g. a fake in tests.
func (c *Client) WithBaseURL(u string) *Client {
	c.base = strings.TrimRight(u, "/")
	return c
}

// Unit is one probe unit from GET /v1/operators.
type Unit struct {
	Key          string `json:"op_key"`
	Operator     string `json:"operator"`
	Name         string `json:"name"`
	Region       string `json:"region"`
	DPI          string `json:"dpi"`
	ChannelState string `json:"channel_state"`
	Probeable    bool   `json:"probeable"`
}

// Units lists the units without the operator whitelist.
func (c *Client) Units(ctx context.Context) ([]Unit, error) {
	var res struct {
		Units []Unit `json:"units"`
	}
	if err := c.do(ctx, http.MethodGet, "/operators?dpi="+dpiMode, nil, "", &res); err != nil {
		return nil, err
	}
	return res.Units, nil
}

// Account is the balance and tier of the key's owner. Credits are kopecks.
type Account struct {
	BalanceCredits int    `json:"balanceCredits"`
	Tier           string `json:"tier"`
}

func (c *Client) Account(ctx context.Context) (Account, error) {
	var res struct {
		BalanceTotal int    `json:"balance_total"`
		Tier         string `json:"tier"`
	}
	if err := c.do(ctx, http.MethodGet, "/account", nil, "", &res); err != nil {
		return Account{}, err
	}
	return Account{BalanceCredits: res.BalanceTotal, Tier: res.Tier}, nil
}

func probeBody(target string, units []string) map[string]any {
	return map[string]any{
		"target":    target,
		"operators": units,
		// Strict selector: TCP only. ICMP adds nothing to the verdict and SNI
		// results are not specified well enough to judge a Reality node by.
		"probes": map[string]bool{"tcp": true},
		"dpi":    dpiMode,
	}
}

// Preview returns the price of one probe through these units, in credits
// (kopecks), without charging.
func (c *Client) Preview(ctx context.Context, target string, units []string) (int, error) {
	var res struct {
		Cost int `json:"cost_credits"`
	}
	if err := c.do(ctx, http.MethodPost, "/probe/preview", probeBody(target, units), "", &res); err != nil {
		return 0, err
	}
	return res.Cost, nil
}

// Leg is the result of one unit.
type Leg struct {
	Unit     string `json:"unit"`
	Operator string `json:"operator"`
	Region   string `json:"region"`
	// Measured: the unit ran the probe and resolved the target.
	Measured bool `json:"measured"`
	// Reachable: the TCP port answered.
	Reachable bool   `json:"reachable"`
	Error     string `json:"error,omitempty"`
}

// ProbeResult is the outcome of a probe of one target.
type ProbeResult struct {
	Legs     []Leg    `json:"legs"`
	Cost     int      `json:"cost"`
	Measured int      `json:"measured"`
	Blocked  int      `json:"blocked"`
	Skipped  []string `json:"skipped,omitempty"`
}

type tcpCell struct {
	OK       bool `json:"ok"`
	Received int  `json:"received"`
	Total    int  `json:"total"`
}

type rawLeg struct {
	OK       bool     `json:"ok"`
	Operator string   `json:"operator"`
	Region   string   `json:"region"`
	Error    *string  `json:"error"`
	DNSFail  bool     `json:"dns_fail"`
	TCPIsTLS bool     `json:"tcp_is_tls"`
	TCP      *tcpCell `json:"tcp"`
}

type rawProbe struct {
	Outcome  string `json:"outcome"`
	Cost     int    `json:"cost_credits"`
	ByTarget map[string]struct {
		ByOperator map[string]rawLeg `json:"by_operator"`
	} `json:"by_target"`
	SkippedUnavailable []struct {
		OpKey string `json:"op_key"`
	} `json:"skipped_unavailable"`
	SkippedDPIOff []struct {
		OpKey    string `json:"op_key"`
		Operator string `json:"operator"`
	} `json:"skipped_dpi_off"`
}

// Probe checks target ("address:port") through the units and waits for the
// result. A probe is paid per unit; retries reuse the same Idempotency-Key so
// a dropped connection never pays twice.
func (c *Client) Probe(ctx context.Context, target string, units []string) (ProbeResult, error) {
	if len(units) == 0 {
		return ProbeResult{}, errors.New("bschek: no units selected")
	}
	key := newIdempotencyKey()
	body := probeBody(target, units)
	for {
		var raw rawProbe
		err := c.do(ctx, http.MethodPost, "/probe", body, key, &raw)
		var apiErr *Error
		switch {
		case err == nil:
			return parseProbe(raw, units), nil
		case errors.As(err, &apiErr) && (apiErr.Code == "request_in_progress" || apiErr.Status == 524):
			// Our own probe is still running: wait and ask again with the same key.
			if err := c.sleep(ctx, pollEvery); err != nil {
				return ProbeResult{}, fmt.Errorf("bschek: probe still running: %w", err)
			}
		default:
			return ProbeResult{}, err
		}
	}
}

func parseProbe(raw rawProbe, units []string) ProbeResult {
	res := ProbeResult{Cost: raw.Cost}
	for _, s := range raw.SkippedUnavailable {
		res.Skipped = append(res.Skipped, s.OpKey)
	}
	for _, s := range raw.SkippedDPIOff {
		if s.OpKey != "" {
			res.Skipped = append(res.Skipped, s.OpKey)
		} else {
			res.Skipped = append(res.Skipped, s.Operator)
		}
	}
	for _, t := range raw.ByTarget {
		for key, l := range t.ByOperator {
			leg := Leg{Unit: key, Operator: l.Operator, Region: l.Region}
			if l.Error != nil {
				leg.Error = *l.Error
			}
			// ok means the probe ran, not that the target answered. A unit
			// that could not resolve the target measured nothing.
			leg.Measured = l.OK && !l.DNSFail && l.TCP != nil
			if leg.Measured {
				// On TLS-validating units a node with someone else's
				// certificate (Reality) fails validation yet answers: any
				// received handshake counts as reachable.
				leg.Reachable = l.TCP.OK || l.TCP.Received > 0
				res.Measured++
				if !leg.Reachable {
					res.Blocked++
				}
			}
			res.Legs = append(res.Legs, leg)
		}
	}
	sortLegs(res.Legs, units)
	return res
}

// sortLegs keeps the order the units were chosen in; units the API added
// (a bare operator expands to all its districts) follow by key.
func sortLegs(legs []Leg, units []string) {
	pos := map[string]int{}
	for i, u := range units {
		pos[u] = i
	}
	rank := func(l Leg) int {
		if p, ok := pos[l.Unit]; ok {
			return p
		}
		return len(units)
	}
	slices.SortStableFunc(legs, func(a, b Leg) int {
		if d := rank(a) - rank(b); d != 0 {
			return d
		}
		return strings.Compare(a.Unit, b.Unit)
	})
}

// Error is the API's error envelope, or a non-JSON failure such as HTTP 524.
type Error struct {
	Status    int
	Code      string
	Message   string
	Retryable bool
}

func (e *Error) Error() string {
	if e.Code != "" {
		return fmt.Sprintf("bschek: %s: %s", e.Code, e.Message)
	}
	return fmt.Sprintf("bschek: HTTP %d: %s", e.Status, e.Message)
}

// Permanent: retrying will not help (bad key, tier, balance, bad request).
func (e *Error) Permanent() bool {
	return !e.Retryable && e.Status >= 400 && e.Status < 500 && e.Code != "request_in_progress" && e.Status != http.StatusTooManyRequests
}

func (c *Client) do(ctx context.Context, method, path string, body any, idemKey string, out any) error {
	if c.key == "" {
		return errors.New("bschek: API key is not set")
	}
	var rd io.Reader
	if body != nil {
		b, err := json.Marshal(body)
		if err != nil {
			return err
		}
		rd = bytes.NewReader(b)
	}
	u, err := url.Parse(c.base + path)
	if err != nil {
		return err
	}
	req, err := http.NewRequestWithContext(ctx, method, u.String(), rd)
	if err != nil {
		return err
	}
	req.Header.Set("Authorization", "Bearer "+c.key)
	req.Header.Set("Accept", "application/json")
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	if idemKey != "" {
		req.Header.Set("Idempotency-Key", idemKey)
	}
	if c.ua != "" {
		req.Header.Set("User-Agent", c.ua)
	}
	resp, err := c.http.Do(req)
	if err != nil {
		return fmt.Errorf("bschek: %w", err)
	}
	defer resp.Body.Close()
	raw, err := io.ReadAll(io.LimitReader(resp.Body, 8<<20))
	if err != nil {
		return fmt.Errorf("bschek: %w", err)
	}
	if resp.StatusCode >= 300 {
		var env struct {
			Error struct {
				Code    string `json:"code"`
				Message string `json:"message"`
				Details struct {
					Retryable bool `json:"retryable"`
				} `json:"details"`
			} `json:"error"`
		}
		if json.Unmarshal(raw, &env) == nil && env.Error.Code != "" {
			return &Error{Status: resp.StatusCode, Code: env.Error.Code, Message: env.Error.Message, Retryable: env.Error.Details.Retryable}
		}
		// 524 and other front-end pages are HTML, not the API envelope.
		return &Error{Status: resp.StatusCode, Message: http.StatusText(resp.StatusCode), Retryable: resp.StatusCode >= 500}
	}
	if out == nil {
		return nil
	}
	if err := json.Unmarshal(raw, out); err != nil {
		return fmt.Errorf("bschek: bad response: %w", err)
	}
	return nil
}

func newIdempotencyKey() string {
	var b [16]byte
	_, _ = rand.Read(b[:])
	b[6] = b[6]&0x0f | 0x40
	b[8] = b[8]&0x3f | 0x80
	h := hex.EncodeToString(b[:])
	return h[0:8] + "-" + h[8:12] + "-" + h[12:16] + "-" + h[16:20] + "-" + h[20:32]
}

func sleepCtx(ctx context.Context, d time.Duration) error {
	t := time.NewTimer(d)
	defer t.Stop()
	select {
	case <-t.C:
		return nil
	case <-ctx.Done():
		return ctx.Err()
	}
}
