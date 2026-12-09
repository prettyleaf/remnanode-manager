package checker

import (
	"context"
	"errors"
	"fmt"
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

func cands(addrs ...string) []probeCandidate {
	out := make([]probeCandidate, len(addrs))
	for i, a := range addrs {
		out[i] = probeCandidate{address: a, port: 443}
	}
	return out
}

func TestSkipReason(t *testing.T) {
	for addr, skip := range map[string]bool{
		"virt.host": true, "de1.VIRT.HOST": true, "node.tail1234.ts.net": true, "peer.netbird.cloud": true,
		"vpn.netbird.selfhosted.": true, "100.101.5.6": true, "10.0.0.5": true, "": true,
		"45.12.3.4": false, "edge.example.net": false, "virthost.example.net": false,
	} {
		if got := skipReason(addr) != ""; got != skip {
			t.Errorf("skipReason(%q) skip=%v, want %v", addr, got, skip)
		}
	}
}

func TestPublicTarget(t *testing.T) {
	c := &Checker{lookupIP: fakeLookup(map[string][]string{
		"internal.lan":     {"10.1.2.3"},
		"edge.example.net": {"10.0.0.9", "45.12.3.4"},
	})}
	ctx := context.Background()

	got, ip, err := c.publicTarget(ctx, cands("10.0.0.5", "virt.host", "internal.lan", "missing.example", "edge.example.net"))
	if err != nil || got.address != "edge.example.net" || ip.String() != "45.12.3.4" {
		t.Fatalf("expected the host name with a public address, got %+v %v %v", got, ip, err)
	}
	if got, _, _ := c.publicTarget(ctx, cands("45.12.3.4", "edge.example.net")); got.address != "45.12.3.4" {
		t.Fatalf("a public node address must win, got %+v", got)
	}
	_, _, err = c.publicTarget(ctx, cands("192.168.1.10", "internal.lan", "n1.tail1.ts.net"))
	if !errors.Is(err, ErrNoPublicAddress) || !strings.Contains(err.Error(), "192.168.1.10") ||
		!strings.Contains(err.Error(), "internal.lan") || !strings.Contains(err.Error(), "Tailscale") {
		t.Fatalf("expected ErrNoPublicAddress naming the candidates, got %v", err)
	}
	if _, _, err := c.publicTarget(ctx, nil); !errors.Is(err, ErrNoPublicAddress) {
		t.Fatalf("expected ErrNoPublicAddress without candidates, got %v", err)
	}
}

func TestSpecCandidates(t *testing.T) {
	sni := "www.example.com"
	spec := specFor(remnawave.Node{Name: "n", Address: "10.0.0.5"}, []remnawave.Host{
		// A placeholder first in order: it must not lend its port or SNI.
		{Address: "virt.host", Port: 1, ViewPosition: 0},
		{Address: "off.example.net", Port: 8443, IsDisabled: true, ViewPosition: 0},
		{Address: "b.example.net", Port: 443, SNI: &sni, ViewPosition: 2},
		{Address: "a.example.net", Port: 2053, ViewPosition: 1},
		{Address: "a.example.net", Port: 2053, ViewPosition: 3},
		{Address: "node.tail1.ts.net", Port: 443, ViewPosition: 4},
		{Address: "100.70.1.2", Port: 443, ViewPosition: 5},
	})
	got := []string{}
	for _, c := range spec.candidates {
		got = append(got, fmt.Sprintf("%s:%d/%s", c.address, c.port, c.sni))
	}
	want := []string{"10.0.0.5:2053/", "a.example.net:2053/", "b.example.net:443/www.example.com", "off.example.net:8443/"}
	if strings.Join(got, ",") != strings.Join(want, ",") {
		t.Fatalf("candidates %v, want %v", got, want)
	}
}

func TestProbeSkipsPrivateAddress(t *testing.T) {
	c, _, clk, st, lab := probeSetup(t, "ip_blocked", true)
	cycles(c, clk, 2)
	c.lookupIP = fakeLookup(map[string][]string{"internal.lan": {"10.1.2.3"}})
	c.probeMu.Lock()
	c.probeSpecs[nodeA] = probeSpec{name: "node-1", candidates: cands("10.0.0.5", "internal.lan")}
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

	// A host with a public address is used instead, with its own port.
	c.lookupIP = fakeLookup(map[string][]string{"edge.example.net": {"45.12.3.4"}})
	c.probeMu.Lock()
	c.probeSpecs[nodeA] = probeSpec{name: "node-1", candidates: []probeCandidate{{address: "10.0.0.5", port: 443}, {address: "edge.example.net", port: 8443}}}
	c.probeMu.Unlock()
	p, err = c.ProbeNode(ctx, nodeA, ProviderLatencyLab)
	if err != nil || p.Target != "edge.example.net" || p.Port != 8443 || lab.count() != 1 {
		t.Fatalf("expected the host address to be checked, got %+v %v (calls %d)", p, err, lab.count())
	}
	lab.mu.Lock()
	defer lab.mu.Unlock()
	if lab.targets[0] != "edge.example.net" {
		t.Fatalf("service got %q", lab.targets[0])
	}
}
