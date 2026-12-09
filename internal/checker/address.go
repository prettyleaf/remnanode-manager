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

// publicTarget returns the first candidate reachable from the internet: a
// public IPv4 literal, or a name that resolves to one. The node's own
// address comes first; a node the panel reaches by a private address is
// checked through the addresses of its hosts, which clients connect to.
func (c *Checker) publicTarget(ctx context.Context, candidates []string) (string, error) {
	var why []string
	for _, cand := range candidates {
		if a, err := netip.ParseAddr(cand); err == nil {
			if publicIPv4(a) {
				return cand, nil
			}
			why = append(why, cand+" is not a public IPv4 address")
			continue
		}
		addrs, err := c.lookupIP(ctx, cand)
		if err != nil {
			why = append(why, fmt.Sprintf("%s does not resolve", cand))
			continue
		}
		public := false
		for _, a := range addrs {
			if publicIPv4(a) {
				public = true
				break
			}
		}
		if public {
			return cand, nil
		}
		why = append(why, cand+" resolves only to private addresses")
	}
	if len(why) == 0 {
		return "", fmt.Errorf("%w: the node has no address", ErrNoPublicAddress)
	}
	return "", fmt.Errorf("%w: %s", ErrNoPublicAddress, strings.Join(why, "; "))
}
