package checker

import (
	"context"
	"errors"
	"fmt"
	"net"
	"net/http"
	"net/netip"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/prettyleaf/remnanode-manager/internal/bschek"
	"github.com/prettyleaf/remnanode-manager/internal/latencylab"
	"github.com/prettyleaf/remnanode-manager/internal/notify"
	"github.com/prettyleaf/remnanode-manager/internal/remnawave"
	"github.com/prettyleaf/remnanode-manager/internal/settings"
	"github.com/prettyleaf/remnanode-manager/internal/store"
)

// Services that check a node from inside Russia.
const (
	ProviderLatencyLab = "latencylab"
	ProviderBschek     = "bschek"
)

// Providers in display order.
var Providers = []string{ProviderLatencyLab, ProviderBschek}

var providerNames = map[string]string{ProviderLatencyLab: "Latency Lab", ProviderBschek: "bschekbot"}

// Outcomes shared by both services. Latency Lab adds port_closed and
// unreachable; bschekbot adds partial (some units blocked, not most).
const (
	OutcomeOK      = "ok"
	OutcomeBlocked = "blocked"
	OutcomePartial = "partial"
)

const (
	// A failed automatic probe is retried this often while the block lasts,
	// at most probeAttempts times, so a flaky API does not eat the daily limit.
	probeRetry    = 10 * time.Minute
	probeAttempts = 3
)

// probeTimeouts: Latency Lab answers within ~90 s; a bschekbot probe is
// usually seconds, but queued units can take minutes.
var probeTimeouts = map[string]time.Duration{ProviderLatencyLab: 110 * time.Second, ProviderBschek: 4 * time.Minute}

// Probe is the latest check of a node by one service.
type Probe struct {
	Provider  string     `json:"provider"`
	Target    string     `json:"target"`
	Port      int        `json:"port"`
	SNI       string     `json:"sni,omitempty"`
	Running   bool       `json:"running"`
	Manual    bool       `json:"manual"`
	StartedAt time.Time  `json:"startedAt"`
	CheckedAt *time.Time `json:"checkedAt,omitempty"`
	// Latency Lab: its verdict code. bschekbot: "blocked/measured" units.
	Verdict string `json:"verdict,omitempty"`
	Outcome string `json:"outcome,omitempty"`
	Note    string `json:"note,omitempty"`
	Error   string `json:"error,omitempty"`
	// bschekbot: result per unit and the price in kopecks.
	Units []bschek.Leg `json:"units,omitempty"`
	Cost  int          `json:"cost,omitempty"`
	// The node whose check of the same address this result reuses.
	SharedWith string `json:"sharedWith,omitempty"`

	attempts  int           // automatic attempts for the current block
	permanent bool          // the error will not go away by retrying (bad key, tier, balance)
	done      chan struct{} // closed when the probe finishes
}

// probeCandidate is one address to check, with the port and SNI clients use
// with it.
type probeCandidate struct {
	address string
	port    int
	sni     string
}

// probeSpec lists the addresses to try for a node, the node's own first,
// then those of its hosts. The first public one is checked.
type probeSpec struct {
	name       string
	candidates []probeCandidate
}

func hostPort(target string, port int) string {
	return net.JoinHostPort(target, strconv.Itoa(port))
}

func hostCandidate(h remnawave.Host) probeCandidate {
	c := probeCandidate{address: strings.TrimSpace(h.Address), port: 443}
	if h.Port > 0 {
		c.port = h.Port
	}
	if h.SNI != nil {
		c.sni = *h.SNI
	}
	return c
}

func specFor(n remnawave.Node, hosts []remnawave.Host) probeSpec {
	// Hosts that cannot lead to the node from outside (virt.host
	// placeholders, Tailscale or NetBird names, private IPs) take no part:
	// neither their address nor their port and SNI.
	usable := make([]remnawave.Host, 0, len(hosts))
	for _, h := range hosts {
		if skipReason(h.Address) == "" {
			usable = append(usable, h)
		}
	}
	slices.SortStableFunc(usable, func(a, b remnawave.Host) int {
		// Enabled hosts first, then the panel's order.
		if a.IsDisabled != b.IsDisabled {
			if a.IsDisabled {
				return 1
			}
			return -1
		}
		return a.ViewPosition - b.ViewPosition
	})

	spec := probeSpec{name: n.Name}
	add := func(c probeCandidate) {
		if c.address == "" || slices.ContainsFunc(spec.candidates, func(x probeCandidate) bool { return x.address == c.address && x.port == c.port }) {
			return
		}
		spec.candidates = append(spec.candidates, c)
	}
	// The node's own address with the port and SNI of its first usable host.
	own := probeCandidate{address: strings.TrimSpace(n.Address), port: 443}
	if len(usable) > 0 {
		first := hostCandidate(usable[0])
		own.port, own.sni = first.port, first.sni
	}
	add(own)
	for _, h := range usable {
		add(hostCandidate(h))
	}
	return spec
}

func providerReady(cfg settings.Settings, provider string) bool {
	switch provider {
	case ProviderLatencyLab:
		return cfg.LatencyLab.Ready()
	case ProviderBschek:
		return cfg.Bschek.Ready()
	}
	return false
}

// ReadyProviders lists the services that can run now.
func ReadyProviders(cfg settings.Settings) []string {
	out := []string{}
	for _, p := range Providers {
		if providerReady(cfg, p) {
			out = append(out, p)
		}
	}
	return out
}

// view copies the probe for the snapshot.
func (p *Probe) view() *Probe {
	if p == nil {
		return nil
	}
	cp := *p
	cp.done = nil
	cp.Units = slices.Clone(p.Units)
	return &cp
}

// confirmed: a finished probe for the current block found a ban.
func (p *Probe) confirmed(blockedSince time.Time) bool {
	return p != nil && !p.Running && p.Outcome == OutcomeBlocked && !p.StartedAt.Before(blockedSince)
}

func (c *Checker) probe(provider, id string) *Probe {
	return c.probes[provider][id]
}

// updateProbeSpecs remembers what to probe for every node, so a manual probe
// between cycles knows the address, port and SNI.
func (c *Checker) updateProbeSpecs(nodes []remnawave.Node, boundHosts map[string][]remnawave.Host) {
	specs := make(map[string]probeSpec, len(nodes))
	for _, n := range nodes {
		specs[n.UUID] = specFor(n, boundHosts[n.UUID])
	}
	c.probeMu.Lock()
	c.probeSpecs = specs
	c.probeMu.Unlock()
}

// ensureProbes starts a check by every ready service for each reported block
// that has none yet, including blocks carried over a restart, and retries
// failed ones.
func (c *Checker) ensureProbes(cfg settings.Settings, states map[string]*store.NodeState, excluded map[string]bool, now time.Time) {
	if !cfg.Block.Enabled {
		return
	}
	for _, provider := range ReadyProviders(cfg) {
		for id, st := range states {
			if st.BlockedSince == nil || excluded[id] {
				continue
			}
			c.probeMu.Lock()
			p := c.probe(provider, id)
			need := false
			switch {
			case p == nil:
				need = true
			case p.Running:
			case p.StartedAt.Before(*st.BlockedSince):
				// A probe from before this block says nothing about it.
				need = true
				p.attempts = 0
			case p.Error != "" && !p.permanent && p.attempts < probeAttempts && now.Sub(p.StartedAt) >= probeRetry:
				need = true
			}
			c.probeMu.Unlock()
			if need {
				c.startProbe(cfg, provider, id, false)
			}
		}
	}
}

// startProbe launches a probe of the node unless one by this service is
// already running and returns it. ok is false when the node is unknown.
func (c *Checker) startProbe(cfg settings.Settings, provider, id string, manual bool) (*Probe, bool) {
	c.probeMu.Lock()
	defer c.probeMu.Unlock()
	spec, known := c.probeSpecs[id]
	if !known {
		return nil, false
	}
	prev := c.probe(provider, id)
	if prev != nil && prev.Running {
		return prev, true
	}
	attempts := 1
	if prev != nil && !manual {
		attempts = prev.attempts + 1
	}
	if manual {
		attempts = 0
	}
	first := probeCandidate{}
	if len(spec.candidates) > 0 {
		first = spec.candidates[0]
	}
	p := &Probe{Provider: provider, Target: first.address, Port: first.port, SNI: first.sni, Running: true, Manual: manual,
		StartedAt: c.now(), attempts: attempts, done: make(chan struct{})}
	if c.probes[provider] == nil {
		c.probes[provider] = map[string]*Probe{}
	}
	c.probes[provider][id] = p
	go c.runProbe(cfg, id, spec, p)
	return p, true
}

func (c *Checker) runProbe(cfg settings.Settings, id string, spec probeSpec, p *Probe) {
	ctx, cancel := context.WithTimeout(context.Background(), probeTimeouts[p.Provider])
	defer cancel()

	var res Probe
	// A private address would read as blocked from outside: pick a public
	// one before spending a paid check, or fail without calling the service.
	cand, ip, err := c.publicTarget(ctx, spec.candidates)
	if err == nil {
		var src *sharedProbe
		c.probeMu.Lock()
		p.Target, p.Port, p.SNI = cand.address, cand.port, cand.sni
		src = c.shareProbe(p, spec.name, ip)
		c.probeMu.Unlock()
		if src != nil {
			res, err = c.awaitShared(ctx, src)
		} else {
			res, err = c.callProvider(ctx, cfg, p.Provider, cand)
		}
	}

	now := c.now()
	c.probeMu.Lock()
	p.Running = false
	p.CheckedAt = &now
	p.Units, p.Cost, p.SharedWith = res.Units, res.Cost, res.SharedWith
	if err != nil {
		p.Error = err.Error()
		p.permanent = permanentProbeError(err)
	} else {
		p.Verdict, p.Outcome, p.Note = res.Verdict, res.Outcome, res.Note
	}
	view := p.view()
	c.probeMu.Unlock()

	// Log before waking the waiters, so a manual check returns with its event saved.
	c.probeReported(cfg, id, spec, view)
	close(p.done)
}

// sharedProbe is the latest paid check of one address by one service.
type sharedProbe struct {
	probe *Probe
	node  string
}

// probeReuse: how long a finished check of an address answers for other
// nodes on the same address.
const probeReuse = 10 * time.Minute

func sharedKey(provider string, ip netip.Addr, cand probeCandidate) string {
	key := hostPort(ip.String(), cand.port)
	if provider == ProviderLatencyLab {
		// Latency Lab's TLS probe uses the SNI too.
		key += "|" + cand.sni
	}
	return key
}

// shareProbe returns a running or recent check of the same address by the
// same service for an automatic probe to reuse, so several nodes on one IP
// are paid for once. Otherwise it registers p as the check of that address.
// Manual probes always run. Called with probeMu held.
func (c *Checker) shareProbe(p *Probe, node string, ip netip.Addr) *sharedProbe {
	key := sharedKey(p.Provider, ip, probeCandidate{port: p.Port, sni: p.SNI})
	if c.probeShared[p.Provider] == nil {
		c.probeShared[p.Provider] = map[string]*sharedProbe{}
	}
	if s := c.probeShared[p.Provider][key]; s != nil && s.probe != p && !p.Manual {
		fresh := s.probe.CheckedAt != nil && s.probe.Error == "" && c.now().Sub(*s.probe.CheckedAt) < probeReuse
		if s.probe.Running || fresh {
			return s
		}
	}
	c.probeShared[p.Provider][key] = &sharedProbe{probe: p, node: node}
	return nil
}

// awaitShared waits for the shared check and copies its verdict; nothing is
// paid again, so the cost stays with the node that ran it.
func (c *Checker) awaitShared(ctx context.Context, s *sharedProbe) (Probe, error) {
	select {
	case <-s.probe.done:
	case <-ctx.Done():
		return Probe{}, errors.New("timed out waiting for the shared check")
	}
	c.probeMu.Lock()
	defer c.probeMu.Unlock()
	src := s.probe
	if src.Error != "" {
		return Probe{SharedWith: s.node}, errors.New(src.Error)
	}
	return Probe{Verdict: src.Verdict, Outcome: src.Outcome, Note: src.Note, Units: slices.Clone(src.Units), SharedWith: s.node}, nil
}

func (c *Checker) callProvider(ctx context.Context, cfg settings.Settings, provider string, cand probeCandidate) (Probe, error) {
	// Both services limit parallel checks per account: queue ours.
	sem := c.probeSems[provider]
	select {
	case sem <- struct{}{}:
		defer func() { <-sem }()
	case <-ctx.Done():
		return Probe{}, errors.New("timed out waiting for another check to finish")
	}
	switch provider {
	case ProviderLatencyLab:
		return c.probeLatencyLab(ctx, cfg, cand)
	case ProviderBschek:
		return c.probeBschek(ctx, cfg, cand)
	}
	return Probe{}, fmt.Errorf("unknown provider %q", provider)
}

func permanentProbeError(err error) bool {
	if errors.Is(err, ErrNoPublicAddress) {
		// Retrying will not help until the node or its hosts change; a new
		// block starts a new check anyway.
		return true
	}
	var ll *latencylab.Error
	if errors.As(err, &ll) {
		return ll.Status == http.StatusUnauthorized || ll.Status == http.StatusForbidden
	}
	var bs *bschek.Error
	if errors.As(err, &bs) {
		return bs.Permanent()
	}
	return false
}

func (c *Checker) probeLatencyLab(ctx context.Context, cfg settings.Settings, cand probeCandidate) (Probe, error) {
	res, err := c.latencyLabClient(cfg).TSPU(ctx, cand.address, cand.port, cand.sni)
	if err != nil {
		return Probe{}, err
	}
	return Probe{Verdict: res.Verdict, Outcome: string(res.Outcome), Note: res.Note}, nil
}

// probeBschek: the node is blocked when most units that measured it could not
// reach its port. The panel still reaches the node, so a port closed to
// Russian mobile networks is a block, not an outage.
func (c *Checker) probeBschek(ctx context.Context, cfg settings.Settings, cand probeCandidate) (Probe, error) {
	res, err := c.bschekClient(cfg).Probe(ctx, hostPort(cand.address, cand.port), cfg.Bschek.Units)
	if err != nil {
		return Probe{}, err
	}
	out := Probe{Units: res.Legs, Cost: res.Cost}
	if res.Measured == 0 {
		msg := "no unit measured the target"
		if len(res.Skipped) > 0 {
			msg += "; unavailable: " + strings.Join(res.Skipped, ", ")
		}
		return out, errors.New("bschek: " + msg)
	}
	out.Verdict = fmt.Sprintf("%d/%d", res.Blocked, res.Measured)
	switch {
	case res.Blocked*2 > res.Measured:
		out.Outcome = OutcomeBlocked
	case res.Blocked == 0:
		out.Outcome = OutcomeOK
	default:
		out.Outcome = OutcomePartial
	}
	var blocked []string
	for _, l := range res.Legs {
		if l.Measured && !l.Reachable {
			blocked = append(blocked, l.Unit)
		}
	}
	out.Note = strings.Join(blocked, ", ")
	return out, nil
}

// probeReported writes the result to the log and, for automatic probes, to Telegram.
func (c *Checker) probeReported(cfg settings.Settings, id string, spec probeSpec, p *Probe) {
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	name := providerNames[p.Provider]
	target := hostPort(p.Target, p.Port)
	meta := map[string]any{"node": spec.name, "target": target, "sni": p.SNI, "manual": p.Manual, "provider": p.Provider}
	if p.SharedWith != "" {
		meta["sharedWith"] = p.SharedWith
	}
	if p.Cost > 0 {
		meta["cost"] = p.Cost
	}
	if p.Error != "" {
		meta["error"] = p.Error
		c.event(ctx, store.Event{Level: "error", Type: "node_probe", NodeUUID: id,
			Message: fmt.Sprintf("%s check of node %q (%s) failed: %s", name, spec.name, target, p.Error), Meta: meta})
		return
	}
	meta["verdict"], meta["outcome"], meta["note"] = p.Verdict, p.Outcome, p.Note
	level := "info"
	if p.Outcome == OutcomeBlocked {
		level = "warn"
	}
	c.event(ctx, store.Event{Level: level, Type: "node_probe", NodeUUID: id,
		Message: fmt.Sprintf("%s check of node %q (%s): %s %s", name, spec.name, target, p.Outcome, p.Verdict), Meta: meta})
	if p.Manual {
		return
	}
	note := p.Note
	if p.Provider == ProviderBschek && note != "" {
		note = "Недоступна у: " + note
	}
	c.tg.Notify(notify.Message{Type: settings.EventNodeProbe, Text: map[string]string{
		"provider": name, "node": spec.name, "target": target, "note": note,
		"verdict": verdictText(p, cfg.Block.RequireConfirm && cfg.Block.DisableHosts),
	}})
}

func verdictText(p *Probe, gates bool) string {
	switch p.Outcome {
	case OutcomeBlocked:
		text := "⛔ Блокировка подтверждена."
		if p.Provider == ProviderBschek {
			text = fmt.Sprintf("⛔ Блокировка подтверждена: порт недоступен у %s единиц.", p.Verdict)
		}
		if gates {
			text += " Хосты ноды будут отключены по правилам блокировок."
		}
		return text
	case OutcomeOK:
		text := "✅ Блокировка не подтвердилась: адрес доступен из РФ."
		if gates {
			text += " Хосты не отключаются, пока блокировку не подтвердит другая проверка."
		}
		return text
	case OutcomePartial:
		return fmt.Sprintf("⚠️ Порт недоступен у %s единиц: это меньшинство, блокировка не подтверждена.", p.Verdict)
	case string(latencylab.OutcomePortClosed):
		return "🔌 Порт закрыт, но IP не в бане: проверьте ноду."
	case string(latencylab.OutcomeUnreachable):
		return "❔ IP не отвечает совсем: бан не проверить."
	}
	return p.Outcome
}

func (c *Checker) latencyLabClient(cfg settings.Settings) *latencylab.Client {
	cl := latencylab.New(cfg.LatencyLab.APIKey, "remnanode-manager/"+c.version)
	if u := c.probeURLs[ProviderLatencyLab]; u != "" {
		cl.WithBaseURL(u)
	}
	return cl
}

func (c *Checker) bschekClient(cfg settings.Settings) *bschek.Client {
	cl := bschek.New(cfg.Bschek.APIKey, "remnanode-manager/"+c.version)
	if u := c.probeURLs[ProviderBschek]; u != "" {
		cl.WithBaseURL(u)
	}
	return cl
}

// confirmedBlocks: nodes whose current block any service confirmed.
func (c *Checker) confirmedBlocks(states map[string]*store.NodeState) map[string]bool {
	c.probeMu.Lock()
	defer c.probeMu.Unlock()
	out := map[string]bool{}
	for id, st := range states {
		if st.BlockedSince == nil {
			continue
		}
		for _, provider := range Providers {
			if c.probe(provider, id).confirmed(*st.BlockedSince) {
				out[id] = true
			}
		}
	}
	return out
}

// ErrProbeUnavailable: the service is off, has no key or, for bschekbot, no units.
var ErrProbeUnavailable = errors.New("probe service is not configured")

// ErrUnknownNode: the node is not in the last panel snapshot.
var ErrUnknownNode = errors.New("unknown node")

// ProbeNode runs a check of the node by one service and waits for it while
// ctx allows; a probe still running then is returned as is and finishes in
// the background.
func (c *Checker) ProbeNode(ctx context.Context, id, provider string) (*Probe, error) {
	cfg := c.store.Settings()
	if !providerReady(cfg, provider) {
		return nil, ErrProbeUnavailable
	}
	p, ok := c.startProbe(cfg, provider, id, true)
	if !ok {
		return nil, ErrUnknownNode
	}
	select {
	case <-p.done:
	case <-ctx.Done():
	}
	c.probeMu.Lock()
	defer c.probeMu.Unlock()
	return p.view(), nil
}

// TestLatencyLab checks a key and returns the account's request window.
func (c *Checker) TestLatencyLab(ctx context.Context, cfg settings.Settings) (latencylab.Account, error) {
	return c.latencyLabClient(cfg).Account(ctx)
}

// TestBschek checks a key and returns the balance and tier.
func (c *Checker) TestBschek(ctx context.Context, cfg settings.Settings) (bschek.Account, error) {
	return c.bschekClient(cfg).Account(ctx)
}

// BschekUnits lists the probe units without the operator whitelist.
func (c *Checker) BschekUnits(ctx context.Context, cfg settings.Settings) ([]bschek.Unit, error) {
	return c.bschekClient(cfg).Units(ctx)
}

// BschekPreview prices one probe through the selected units. The price does
// not depend on the target, and a node's private address would be refused.
func (c *Checker) BschekPreview(ctx context.Context, cfg settings.Settings) (int, error) {
	return c.bschekClient(cfg).Preview(ctx, "example.com:443", cfg.Bschek.Units)
}

// probeViews copies the latest probes of every node, in provider order.
func (c *Checker) probeViews() map[string][]*Probe {
	c.probeMu.Lock()
	defer c.probeMu.Unlock()
	out := map[string][]*Probe{}
	for _, provider := range Providers {
		for id, p := range c.probes[provider] {
			out[id] = append(out[id], p.view())
		}
	}
	return out
}
