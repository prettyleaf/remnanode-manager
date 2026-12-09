package checker

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"sync"
	"testing"
	"time"

	"github.com/prettyleaf/remnanode-manager/internal/settings"
	"github.com/prettyleaf/remnanode-manager/internal/store"
)

// fakeLab answers the TSPU check with a fixed verdict and counts the calls.
type fakeLab struct {
	mu      sync.Mutex
	verdict string
	calls   int
	targets []string
}

func (l *fakeLab) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	l.mu.Lock()
	defer l.mu.Unlock()
	l.calls++
	var body struct {
		Target string `json:"target"`
	}
	_ = json.NewDecoder(r.Body).Decode(&body)
	l.targets = append(l.targets, body.Target)
	_ = json.NewEncoder(w).Encode(map[string]any{"ok": true, "result": map[string]any{
		"host": body.Target, "port": 443, "source": "wire",
		"result": map[string]any{"verdict": l.verdict, "note": "test"},
	}})
}

func (l *fakeLab) count() int {
	l.mu.Lock()
	defer l.mu.Unlock()
	return l.calls
}

// waitProbes waits for the probes started so far to finish.
func waitProbes(t *testing.T, c *Checker) {
	t.Helper()
	c.probeMu.Lock()
	var pending []chan struct{}
	for _, byNode := range c.probes {
		for _, p := range byNode {
			if p.Running {
				pending = append(pending, p.done)
			}
		}
	}
	c.probeMu.Unlock()
	for _, ch := range pending {
		select {
		case <-ch:
		case <-time.After(5 * time.Second):
			t.Fatal("probe did not finish")
		}
	}
}

func probeSetup(t *testing.T, verdict string, requireConfirm bool) (*Checker, *fakePanel, *clock, *store.Store, *fakeLab) {
	t.Helper()
	lab := &fakeLab{verdict: verdict}
	srv := httptest.NewServer(lab)
	t.Cleanup(srv.Close)
	c, panel, clk, st := blockSetup(t, func(s *settings.Settings) {
		s.Block.DisableHosts = true
		s.Block.DisableMinutes = 10
		s.LatencyLab = settings.LatencyLab{Enabled: true, APIKey: "ll_test"}
		s.Block.RequireConfirm = requireConfirm
	})
	c.probeURLs[ProviderLatencyLab] = srv.URL
	return c, panel, clk, st, lab
}

// blockNode makes nodeA look blocked and waits for its probe.
func blockNode(t *testing.T, c *Checker, panel *fakePanel, clk *clock, st *store.Store) {
	t.Helper()
	cycles(c, clk, 40)
	panel.setOnline(nodeA, 0)
	cycles(c, clk, 6)
	if eventCount(t, st, "node_blocked") != 1 {
		t.Fatal("block not reported")
	}
	waitProbes(t, c)
}

func TestProbeConfirmsBlock(t *testing.T) {
	c, panel, clk, st, lab := probeSetup(t, "ip_blocked", true)
	blockNode(t, c, panel, clk, st)
	if lab.count() != 1 || eventCount(t, st, "node_probe") != 1 {
		t.Fatalf("expected one probe, got %d calls", lab.count())
	}
	if ps := nodeView(c, nodeA).Probes; len(ps) != 1 || ps[0].Outcome != "blocked" || ps[0].Running || ps[0].Provider != ProviderLatencyLab {
		t.Fatalf("probe not in the snapshot: %+v", ps)
	}
	cycles(c, clk, 11)
	if !panel.hostDisabled(hostA) {
		t.Fatal("confirmed block did not disable the host")
	}
	// The confirmation is not asked again for the same block.
	cycles(c, clk, 30)
	if lab.count() != 1 {
		t.Fatalf("probe repeated for the same block: %d calls", lab.count())
	}
}

func TestProbeRejectsBlock(t *testing.T) {
	c, panel, clk, st, lab := probeSetup(t, "ok", true)
	blockNode(t, c, panel, clk, st)
	if c.Snapshot().Stats.HostsAtRisk != 0 {
		t.Fatal("unconfirmed block puts the host at risk")
	}
	cycles(c, clk, 30)
	if panel.hostDisabled(hostA) {
		t.Fatal("host disabled although the check found the address reachable")
	}
	if lab.count() != 1 {
		t.Fatalf("expected one probe, got %d", lab.count())
	}
}

func TestProbeWithoutConfirmOnlyReports(t *testing.T) {
	c, panel, clk, st, lab := probeSetup(t, "ok", false)
	blockNode(t, c, panel, clk, st)
	cycles(c, clk, 11)
	if !panel.hostDisabled(hostA) {
		t.Fatal("without confirmation the block rules alone must disable the host")
	}
	if lab.count() != 1 || eventCount(t, st, "node_probe") != 1 {
		t.Fatal("probe not reported")
	}
}

func TestManualProbe(t *testing.T) {
	c, _, clk, st, lab := probeSetup(t, "port_closed", false)
	cycles(c, clk, 2)
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	p, err := c.ProbeNode(ctx, nodeA, ProviderLatencyLab)
	if err != nil {
		t.Fatal(err)
	}
	if p.Outcome != "port_closed" || !p.Manual || p.Target == "" || lab.count() != 1 {
		t.Fatalf("unexpected manual probe %+v", p)
	}
	if eventCount(t, st, "node_probe") != 1 {
		t.Fatal("manual probe not logged")
	}
	if _, err := c.ProbeNode(ctx, "missing", ProviderLatencyLab); err != ErrUnknownNode {
		t.Fatalf("expected ErrUnknownNode, got %v", err)
	}
	if _, err := c.ProbeNode(ctx, nodeA, ProviderBschek); err != ErrProbeUnavailable {
		t.Fatalf("expected ErrProbeUnavailable for an unconfigured service, got %v", err)
	}
}

// fakeBschek answers /v1/probe: the first `blocked` units cannot reach the port.
type fakeBschek struct {
	mu      sync.Mutex
	blocked int
	calls   int
}

func (b *fakeBschek) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	b.mu.Lock()
	defer b.mu.Unlock()
	b.calls++
	var body struct {
		Target    string   `json:"target"`
		Operators []string `json:"operators"`
	}
	_ = json.NewDecoder(r.Body).Decode(&body)
	legs := map[string]any{}
	for i, u := range body.Operators {
		ok := i >= b.blocked
		recv := 0
		if ok {
			recv = 3
		}
		legs[u] = map[string]any{"ok": true, "operator": "op", "region": "ЦФО", "dpi": "off", "dns_fail": false,
			"tcp": map[string]any{"ok": ok, "received": recv, "total": 3}}
	}
	_ = json.NewEncoder(w).Encode(map[string]any{"outcome": "done", "cost_credits": 300, "refunded": 0,
		"by_target": map[string]any{body.Target: map[string]any{"by_operator": legs}}})
}

func (b *fakeBschek) count() int {
	b.mu.Lock()
	defer b.mu.Unlock()
	return b.calls
}

func bschekSetup(t *testing.T, blocked int) (*Checker, *fakePanel, *clock, *store.Store, *fakeBschek) {
	t.Helper()
	fake := &fakeBschek{blocked: blocked}
	srv := httptest.NewServer(fake)
	t.Cleanup(srv.Close)
	c, panel, clk, st := blockSetup(t, func(s *settings.Settings) {
		s.Block.DisableHosts = true
		s.Block.DisableMinutes = 10
		s.Block.RequireConfirm = true
		s.Bschek = settings.Bschek{Enabled: true, APIKey: "bsk_live_test", Units: []string{"mts|цфо|off", "beeline|пфо|off", "megafon|цфо|off"}}
	})
	c.probeURLs[ProviderBschek] = srv.URL
	return c, panel, clk, st, fake
}

func TestBschekConfirmsByMajority(t *testing.T) {
	c, panel, clk, st, fake := bschekSetup(t, 2)
	blockNode(t, c, panel, clk, st)
	ps := nodeView(c, nodeA).Probes
	if len(ps) != 1 || ps[0].Provider != ProviderBschek || ps[0].Outcome != OutcomeBlocked || ps[0].Verdict != "2/3" || len(ps[0].Units) != 3 {
		t.Fatalf("unexpected bschekbot probe: %+v", ps)
	}
	if ps[0].Units[0].Unit != "mts|цфо|off" || ps[0].Units[0].Reachable || !ps[0].Units[2].Reachable {
		t.Fatalf("units out of order or misread: %+v", ps[0].Units)
	}
	cycles(c, clk, 11)
	if !panel.hostDisabled(hostA) || fake.count() != 1 {
		t.Fatalf("confirmed block did not disable the host (calls %d)", fake.count())
	}
}

func TestBschekMinorityDoesNotConfirm(t *testing.T) {
	c, panel, clk, st, _ := bschekSetup(t, 1)
	blockNode(t, c, panel, clk, st)
	if ps := nodeView(c, nodeA).Probes; len(ps) != 1 || ps[0].Outcome != OutcomePartial {
		t.Fatalf("expected a partial outcome, got %+v", ps)
	}
	cycles(c, clk, 30)
	if panel.hostDisabled(hostA) {
		t.Fatal("one blocked unit out of three disabled the host")
	}
}

func TestProbeSharedAddress(t *testing.T) {
	// Both fake nodes live on 1.1.1.1: one block check must answer for both.
	c, panel, clk, st := blockSetup(t, func(s *settings.Settings) {
		s.Block.DisableHosts = true
		s.Block.DisableMinutes = 10
		s.Block.RequireConfirm = true
		s.Block.GuardPercent = 0
		s.Bschek = settings.Bschek{Enabled: true, APIKey: "bsk_live_test", Units: []string{"mts|цфо|off", "beeline|пфо|off", "megafon|цфо|off"}}
	})
	fake := &fakeBschek{blocked: 3}
	srv := httptest.NewServer(fake)
	t.Cleanup(srv.Close)
	c.probeURLs[ProviderBschek] = srv.URL

	cycles(c, clk, 40)
	panel.setOnline(nodeA, 0)
	panel.setOnline(nodeB, 0)
	cycles(c, clk, 6)
	waitProbes(t, c)
	if eventCount(t, st, "node_blocked") != 2 {
		t.Fatal("both blocks not reported")
	}
	if fake.count() != 1 {
		t.Fatalf("two nodes on one address must be checked once, got %d calls", fake.count())
	}
	a, b := nodeView(c, nodeA).Probes, nodeView(c, nodeB).Probes
	if len(a) != 1 || len(b) != 1 || a[0].Outcome != OutcomeBlocked || b[0].Outcome != OutcomeBlocked {
		t.Fatalf("both nodes need the verdict: %+v %+v", a, b)
	}
	if (a[0].SharedWith == "") == (b[0].SharedWith == "") {
		t.Fatalf("exactly one node must reuse the other's check: %q %q", a[0].SharedWith, b[0].SharedWith)
	}
	if (a[0].Cost == 0) == (b[0].Cost == 0) {
		t.Fatalf("the cost belongs to the node that paid: %d %d", a[0].Cost, b[0].Cost)
	}
	cycles(c, clk, 11)
	if !panel.hostDisabled(hostA) || !panel.hostDisabled(hostB) {
		t.Fatal("the shared confirmation must disable both nodes' hosts")
	}

	// A manual check never reuses: it is what the button promises.
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	if _, err := c.ProbeNode(ctx, nodeB, ProviderBschek); err != nil || fake.count() != 2 {
		t.Fatalf("manual check must call the service again (calls %d, %v)", fake.count(), err)
	}
}
