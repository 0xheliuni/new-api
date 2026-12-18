// Package channelsso implements the Channel SSO feature: proxying admin
// access to upstream channel back-offices through short-lived, randomly
// labeled subdomains. This file holds configuration resolution and the
// enabled/disabled gate; see crypto.go for credential sealing.
package channelsso

import (
	"errors"
	"os"
	"strings"
	"sync"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/setting/system_setting"
)

// defaultSessionTTL is used whenever neither the System Settings value nor
// SSO_SESSION_TTL is set, or the environment value is unparsable or
// non-positive.
const defaultSessionTTL = 2 * time.Hour

// ErrDisabled is returned by Enabled when Channel SSO is not available on
// this server, and callers MUST surface it (or an equivalent message) rather
// than proceeding with any SSO flow. Enabled returns a *DisabledError whose
// text names the unmet condition; errors.Is(err, ErrDisabled) still matches.
var ErrDisabled = errors.New("Channel SSO is not enabled on this server")

// DisabledError carries the specific condition that keeps Channel SSO
// disabled. Reason is an English message that doubles as a web console i18n
// key, so its text MUST stay stable.
type DisabledError struct {
	Reason string
}

func (e *DisabledError) Error() string { return e.Reason }

// Is keeps errors.Is(err, ErrDisabled) working for every reason.
func (e *DisabledError) Is(target error) bool { return target == ErrDisabled }

// Config is the effective Channel SSO configuration: the administrator's
// System Settings values layered over the process environment.
type Config struct {
	// ProxyDomain is the parent domain under which per-session subdomains
	// are minted, as host[:port].
	ProxyDomain string
	// Scheme is the scheme used for proxy subdomain origins.
	Scheme string
	// SessionTTL is how long an activated SSO session stays valid.
	SessionTTL time.Duration
	// AllowHTTPUpstream permits a plain-http upstream console URL while the
	// proxy scheme is https. Off unless enabled in System Settings.
	AllowHTTPUpstream bool
}

// envSettings is the environment baseline captured once by LoadConfig,
// after .env has been read into the process environment.
type envSettings struct {
	ProxyDomain    string
	Scheme         string
	SessionTTL     time.Duration
	explicitSecret bool
}

var (
	mu  sync.RWMutex
	env envSettings
)

// LoadConfig captures the SSO_* environment variables as the fallback
// configuration and returns the effective Config. Call it once at process
// startup, after common.InitEnv. System Settings values are layered on top
// every time Current is called, so changes saved from the console apply
// without a restart.
func LoadConfig() Config {
	loaded := envSettings{
		ProxyDomain:    strings.TrimSpace(os.Getenv("SSO_PROXY_DOMAIN")),
		Scheme:         strings.TrimSpace(os.Getenv("SSO_PROXY_SCHEME")),
		SessionTTL:     parseSessionTTL(os.Getenv("SSO_SESSION_TTL")),
		explicitSecret: os.Getenv("CRYPTO_SECRET") != "" || os.Getenv("SESSION_SECRET") != "",
	}
	if loaded.Scheme == "" {
		loaded.Scheme = "https"
	}
	mu.Lock()
	env = loaded
	mu.Unlock()
	return Current()
}

// Current composes the effective configuration: the System Settings group
// wins, the environment baseline fills the gaps, and the built-in defaults
// fill the rest.
func Current() Config {
	mu.RLock()
	base := env
	mu.RUnlock()

	cfg := Config{
		ProxyDomain: base.ProxyDomain,
		Scheme:      base.Scheme,
		SessionTTL:  base.SessionTTL,
	}
	if cfg.Scheme == "" {
		cfg.Scheme = "https"
	}
	if cfg.SessionTTL <= 0 {
		cfg.SessionTTL = defaultSessionTTL
	}

	if settings := system_setting.GetChannelSSOSettings(); settings != nil {
		if domain := settings.EffectiveProxyDomain(); domain != "" {
			cfg.ProxyDomain = domain
		}
		if scheme := settings.EffectiveScheme(); scheme != "" {
			cfg.Scheme = scheme
		}
		if seconds := settings.EffectiveSessionTTL(); seconds > 0 {
			cfg.SessionTTL = time.Duration(seconds) * time.Second
		}
		cfg.AllowHTTPUpstream = settings.AllowHTTPUpstream
	}
	return cfg
}

// Secret returns the key material used to seal upstream credentials: the
// System Settings secret when set, otherwise the process CryptoSecret
// (CRYPTO_SECRET or SESSION_SECRET). It never returns an empty string, but
// Enabled still requires a persistent secret; CryptoSecret may be a random
// per-process value when no environment secret was configured.
func Secret() string {
	if settings := system_setting.GetChannelSSOSettings(); settings != nil {
		if secret := settings.EffectiveSecret(); secret != "" {
			return secret
		}
	}
	return common.CryptoSecret
}

// SecretSource reports where the persistent secret comes from: "settings",
// "environment", or "" when only the non-persistent per-process default
// exists (which keeps the feature disabled).
func SecretSource() string {
	if settings := system_setting.GetChannelSSOSettings(); settings != nil && settings.EffectiveSecret() != "" {
		return "settings"
	}
	mu.RLock()
	explicit := env.explicitSecret
	mu.RUnlock()
	if explicit {
		return "environment"
	}
	return ""
}

// Enabled reports whether Channel SSO is available on this server. It
// returns nil when enabled, or a *DisabledError naming the unmet condition:
// a valid scheme, a configured proxy domain, a persistent encryption
// secret (System Settings or CRYPTO_SECRET/SESSION_SECRET), and — when the
// scheme is https — secure session cookies.
//
// Every handler and background task that performs an SSO action MUST call
// Enabled and stop on error before doing anything else.
func Enabled() error {
	cfg := Current()
	if cfg.Scheme != "https" && cfg.Scheme != "http" {
		return &DisabledError{Reason: "The SSO proxy scheme must be https or http"}
	}
	if cfg.ProxyDomain == "" {
		return &DisabledError{Reason: "Set the SSO proxy domain in System Settings or SSO_PROXY_DOMAIN in the server environment"}
	}
	if SecretSource() == "" {
		return &DisabledError{Reason: "Set the Channel SSO secret in System Settings or CRYPTO_SECRET in the server environment"}
	}
	if cfg.Scheme == "https" && !common.SessionCookieSecure {
		return &DisabledError{Reason: "When the SSO proxy uses https, set SESSION_COOKIE_SECURE=true and SESSION_COOKIE_TRUSTED_URL in the server environment"}
	}
	return nil
}

// ProxyOrigin builds the full origin for a proxy subdomain label, using the
// current Scheme and ProxyDomain (scheme://label.domain[:port]). Callers
// MUST check Enabled before relying on the result.
func ProxyOrigin(label string) string {
	cfg := Current()
	return cfg.Scheme + "://" + label + "." + cfg.ProxyDomain
}

// parseSessionTTL parses SSO_SESSION_TTL, falling back to defaultSessionTTL
// when raw is empty, unparsable, or non-positive.
func parseSessionTTL(raw string) time.Duration {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return defaultSessionTTL
	}
	d, err := time.ParseDuration(raw)
	if err != nil || d <= 0 {
		return defaultSessionTTL
	}
	return d
}
