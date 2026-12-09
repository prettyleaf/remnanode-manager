package checker

import (
	"context"
	"errors"
	"net/netip"
	"strings"
	"testing"
	"time"

	"github.com/prettyleaf/remnanode-manager/internal/remnawave"
)

func TestPublicIPv4(t *testing.T) {
	for addr, want := range map[string]bool{
		"1.1.1.1": true, "45.12.3.4": true, "::ffff:8.8.8.8": true,
		"10.0.0.5": false, "172.20.1.1": false, "192.168.1.10": false, "100.64.0.7": false,
		"127.0.0.1": false, "169.254.1.1": false, "203.0.113.5": false, "0.0.0.0": false,
		"2001:4860:4860::8888": false, "fd00::1": false,
	} {
		if got := publicIPv4(netip.MustParseAddr(addr)); got != want {
			t.Errorf("publicIPv4(%s) = %v, want %v", addr, got, want)
		}
	}
}

func fakeLookup(table map[string][]string) func(context.Context, string) ([]netip.Addr, error) {
	return func(_ context.Context, host string) ([]netip.Addr, error) {
		ips, ok := table[host]
		if !ok {
			return nil, errors.New("no such host")
		}
		out := make([]netip.Addr, len(ips))
		for i, ip := range ips {
			out[i] = netip.MustParseAddr(ip)
		}
		return out, nil
	}
}

func TestPublicTarget(t *testing.T) {
	c := &Checker{lookupIP: fakeLookup(map[string][]string{
		"internal.lan":     {"10.1.2.3"},
		"edge.example.net": {"10.0.0.9", "45.12.3.4"},
	})}
	ctx := context.Background()

	got, err := c.publicTarget(ctx, []string{"10.0.0.5", "internal.lan", "missing.example", "edge.example.net"})
	if err != nil || got != "edge.example.net" {
		t.Fatalf("expected the host name with a public address, got %q %v", got, err)
	}
	if got, _ := c.publicTarget(ctx, []string{"45.12.3.4", "edge.example.net"}); got != "45.12.3.4" {
		t.Fatalf("a public node address must win, got %q", got)
	}
	_, err = c.publicTarget(ctx, []string{"192.168.1.10", "internal.lan"})
	if !errors.Is(err, ErrNoPublicAddress) || !strings.Contains(err.Error(), "192.168.1.10") || !strings.Contains(err.Error(), "internal.lan") {
		t.Fatalf("expected ErrNoPublicAddress naming the candidates, got %v", err)
	}
	if _, err := c.publicTarget(ctx, nil); !errors.Is(err, ErrNoPublicAddress) {
		t.Fatalf("expected ErrNoPublicAddress without candidates, got %v", err)
	}
}

func TestSpecCandidates(t *testing.T) {
	sni := "www.example.com"
	spec := specFor(remnawave.Node{Name: "n", Address: "10.0.0.5"}, []remnawave.Host{
		{Address: "off.example.net", Port: 8443, IsDisabled: true, ViewPosition: 0},
		{Address: "b.example.net", Port: 443, SNI: &sni, ViewPosition: 2},
		{Address: "a.example.net", Port: 2053, ViewPosition: 1},
		{Address: "a.example.net", Port: 443, ViewPosition: 3},
	})
	want := []string{"10.0.0.5", "a.example.net", "b.example.net", "off.example.net"}
	if strings.Join(spec.candidates, ",") != strings.Join(want, ",") {
		t.Fatalf("candidates %v, want %v", spec.candidates, want)
	}
	// Port and SNI still come from the first enabled host.
	if spec.port != 2053 || spec.sni != "" {
		t.Fatalf("unexpected port/sni %d %q", spec.port, spec.sni)
	}
}

func TestProbeSkipsPrivateAddress(t *testing.T) {
	c, _, clk, st, lab := probeSetup(t, "ip_blocked", true)
	cycles(c, clk, 2)
	c.lookupIP = fakeLookup(map[string][]string{"internal.lan": {"10.1.2.3"}})
	c.probeMu.Lock()
	c.probeSpecs[nodeA] = probeSpec{name: "node-1", candidates: []string{"10.0.0.5", "internal.lan"}, port: 443}
	c.probeMu.Unlock()

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	p, err := c.ProbeNode(ctx, nodeA, ProviderLatencyLab)
	if err != nil {
		t.Fatal(err)
	}
	if lab.count() != 0 {
		t.Fatalf("a private address must not reach the paid service, got %d calls", lab.count())
	}
	if !strings.Contains(p.Error, "no public IPv4 address") || p.Outcome != "" {
		t.Fatalf("expected a no-public-address error, got %+v", p)
	}
	if eventCount(t, st, "node_probe") != 1 {
		t.Fatal("the skipped check must still be logged")
	}

	// A host with a public address is used instead.
	c.lookupIP = fakeLookup(map[string][]string{"edge.example.net": {"45.12.3.4"}})
	c.probeMu.Lock()
	c.probeSpecs[nodeA] = probeSpec{name: "node-1", candidates: []string{"10.0.0.5", "edge.example.net"}, port: 443}
	c.probeMu.Unlock()
	p, err = c.ProbeNode(ctx, nodeA, ProviderLatencyLab)
	if err != nil || p.Target != "edge.example.net" || lab.count() != 1 {
		t.Fatalf("expected the host address to be checked, got %+v %v (calls %d)", p, err, lab.count())
	}
	lab.mu.Lock()
	defer lab.mu.Unlock()
	if lab.targets[0] != "edge.example.net" {
		t.Fatalf("service got %q", lab.targets[0])
	}
}
