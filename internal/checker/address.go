package checker

import (
	"context"
	"errors"
	"fmt"
	"net"
	"net/netip"
	"strings"
	"time"
)

// Address ranges nobody can reach from the internet, or that the check
// services refuse: private networks, CGNAT, loopback, link-local,
// documentation, benchmarking, multicast and reserved space (RFC 6890).
var reservedPrefixes = []netip.Prefix{
	netip.MustParsePrefix("0.0.0.0/8"),
	netip.MustParsePrefix("10.0.0.0/8"),
	netip.MustParsePrefix("100.64.0.0/10"),
	netip.MustParsePrefix("127.0.0.0/8"),
	netip.MustParsePrefix("169.254.0.0/16"),
	netip.MustParsePrefix("172.16.0.0/12"),
	netip.MustParsePrefix("192.0.0.0/24"),
	netip.MustParsePrefix("192.0.2.0/24"),
	netip.MustParsePrefix("192.168.0.0/16"),
	netip.MustParsePrefix("198.18.0.0/15"),
	netip.MustParsePrefix("198.51.100.0/24"),
	netip.MustParsePrefix("203.0.113.0/24"),
	netip.MustParsePrefix("224.0.0.0/4"),
	netip.MustParsePrefix("240.0.0.0/4"),
}

const lookupTimeout = 5 * time.Second

// publicIPv4: reachable from the internet. Both services check IPv4 only
// (bschekbot skips IPv6 targets), so IPv6 does not count.
func publicIPv4(a netip.Addr) bool {
	a = a.Unmap()
	if !a.Is4() {
		return false
	}
	for _, p := range reservedPrefixes {
		if p.Contains(a) {
			return false
		}
	}
	return true
}

// ErrNoPublicAddress: neither the node nor its hosts have an address the
// check services could reach, e.g. the panel talks to the node over a
// private network.
var ErrNoPublicAddress = errors.New("no public IPv4 address to check")

func lookupIPv4(ctx context.Context, host string) ([]netip.Addr, error) {
	ctx, cancel := context.WithTimeout(ctx, lookupTimeout)
	defer cancel()
	return net.DefaultResolver.LookupNetIP(ctx, "ip4", host)
}

// Host addresses that never lead to the node from outside: Remnawave
// placeholder hosts and names inside Tailscale or NetBird networks. They are
// skipped without a DNS lookup.
var skippedHostSuffixes = []string{".ts.net", ".netbird.cloud", ".netbird.selfhosted"}

// skipReason tells why an address is not worth checking, or "" when it is.
func skipReason(address string) string {
	a := strings.ToLower(strings.TrimSuffix(strings.TrimSpace(address), "."))
	switch {
	case a == "":
		return "empty"
	case strings.Contains(a, "virt.host"):
		return "a virt.host placeholder"
	}
	for _, suf := range skippedHostSuffixes {
		if strings.HasSuffix(a, suf) {
			return "inside a Tailscale or NetBird network"
		}
	}
	if ip, err := netip.ParseAddr(a); err == nil && !publicIPv4(ip) {
		return "not a public IPv4 address"
	}
	return ""
}

// publicTarget returns the first candidate reachable from the internet, with
// the public IPv4 address it stands for: the literal itself, or the first
// public address a name resolves to. The node's own address comes first; a
// node the panel reaches by a private address is checked through the
// addresses of its hosts, which clients connect to.
func (c *Checker) publicTarget(ctx context.Context, candidates []probeCandidate) (probeCandidate, netip.Addr, error) {
	var why []string
	for _, cand := range candidates {
		if r := skipReason(cand.address); r != "" {
			why = append(why, fmt.Sprintf("%s is %s", cand.address, r))
			continue
		}
		if a, err := netip.ParseAddr(cand.address); err == nil {
			return cand, a.Unmap(), nil
		}
		addrs, err := c.lookupIP(ctx, cand.address)
		if err != nil {
			why = append(why, cand.address+" does not resolve")
			continue
		}
		for _, a := range addrs {
			if publicIPv4(a) {
				return cand, a.Unmap(), nil
			}
		}
		why = append(why, cand.address+" resolves only to private addresses")
	}
	if len(why) == 0 {
		return probeCandidate{}, netip.Addr{}, fmt.Errorf("%w: the node has no address", ErrNoPublicAddress)
	}
	return probeCandidate{}, netip.Addr{}, fmt.Errorf("%w: %s", ErrNoPublicAddress, strings.Join(why, "; "))
}
