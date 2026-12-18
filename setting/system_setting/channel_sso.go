package system_setting

import (
	"errors"
	"fmt"
	"net"
	"strconv"
	"strings"

	"github.com/QuantumNous/new-api/setting/config"
)

// ChannelSSOSettings holds the administrator-editable configuration of the
// Channel SSO feature (System Settings → Channel SSO). Every field is
// persisted as an option named channel_sso.<json tag>.
//
// An empty field means "not configured here": the feature falls back to the
// SSO_* environment variables and, for Secret, to CRYPTO_SECRET or
// SESSION_SECRET. Secret is deliberately named with a "secret" suffix so the
// general options API never returns it; the console treats a blank value as
// "keep the saved one".
type ChannelSSOSettings struct {
	ProxyDomain string `json:"proxy_domain"`
	Scheme      string `json:"scheme"`
	SessionTTL  int    `json:"session_ttl"`
	Secret      string `json:"secret"`
	// AllowHTTPUpstream lets a channel's upstream console URL use plain http
	// even when the proxy scheme is https. It is off by default because the
	// server signs in to and proxies the upstream over that hop, sending the
	// upstream username, password, and session unencrypted.
	AllowHTTPUpstream bool `json:"allow_http_upstream"`
}

// Option keys of the Channel SSO settings group.
const (
	ChannelSSOProxyDomainOption       = "channel_sso.proxy_domain"
	ChannelSSOSchemeOption            = "channel_sso.scheme"
	ChannelSSOSessionTTLOption        = "channel_sso.session_ttl"
	ChannelSSOSecretOption            = "channel_sso.secret"
	ChannelSSOAllowHTTPUpstreamOption = "channel_sso.allow_http_upstream"

	// ChannelSSOMinSessionTTL and ChannelSSOMaxSessionTTL bound the session
	// lifetime an administrator may configure, in seconds. The default
	// matches the environment default of two hours.
	ChannelSSOMinSessionTTL     = 60
	ChannelSSOMaxSessionTTL     = 7 * 24 * 60 * 60
	ChannelSSODefaultSessionTTL = 2 * 60 * 60

	// ChannelSSOMinSecretLength is the minimum length accepted for the
	// credential-encryption secret. The secret protects every stored
	// upstream password, so it must carry real entropy.
	ChannelSSOMinSecretLength = 32
	ChannelSSOMaxSecretLength = 512
)

var defaultChannelSSOSettings = ChannelSSOSettings{}

func init() {
	config.GlobalConfig.Register("channel_sso", &defaultChannelSSOSettings)
}

// GetChannelSSOSettings returns the live settings filled from the database
// and updated in place by the options API.
func GetChannelSSOSettings() *ChannelSSOSettings {
	return &defaultChannelSSOSettings
}

// IsChannelSSOOption reports whether key belongs to the Channel SSO group.
func IsChannelSSOOption(key string) bool {
	return key == ChannelSSOProxyDomainOption ||
		key == ChannelSSOSchemeOption ||
		key == ChannelSSOSessionTTLOption ||
		key == ChannelSSOSecretOption ||
		key == ChannelSSOAllowHTTPUpstreamOption
}

var (
	ErrChannelSSOProxyDomainInvalid       = errors.New("the SSO proxy domain must be a host or host:port without a scheme, path, wildcard, or whitespace")
	ErrChannelSSOSchemeInvalid            = errors.New("the SSO proxy scheme must be https or http")
	ErrChannelSSOSessionTTLInvalid        = fmt.Errorf("the SSO session lifetime must be a whole number of seconds between %d and %d", ChannelSSOMinSessionTTL, ChannelSSOMaxSessionTTL)
	ErrChannelSSOSecretInvalid            = fmt.Errorf("the SSO secret must be %d to %d characters without surrounding whitespace", ChannelSSOMinSecretLength, ChannelSSOMaxSecretLength)
	ErrChannelSSOAllowHTTPUpstreamInvalid = errors.New("the allow HTTP upstream option must be true or false")
)

// ValidateChannelSSOOption validates one option write before it is
// persisted. An empty value is always allowed: it clears the override and
// falls back to the environment (or disables the feature when there is no
// fallback).
func ValidateChannelSSOOption(key, value string) error {
	switch key {
	case ChannelSSOProxyDomainOption:
		return validateChannelSSOProxyDomain(value)
	case ChannelSSOSchemeOption:
		if value == "" || value == "https" || value == "http" {
			return nil
		}
		return ErrChannelSSOSchemeInvalid
	case ChannelSSOSessionTTLOption:
		if value == "" {
			return nil
		}
		seconds, err := strconv.Atoi(value)
		if err != nil || seconds < ChannelSSOMinSessionTTL || seconds > ChannelSSOMaxSessionTTL {
			return ErrChannelSSOSessionTTLInvalid
		}
		return nil
	case ChannelSSOSecretOption:
		if value == "" {
			return nil
		}
		if value != strings.TrimSpace(value) || len(value) < ChannelSSOMinSecretLength || len(value) > ChannelSSOMaxSecretLength {
			return ErrChannelSSOSecretInvalid
		}
		return nil
	case ChannelSSOAllowHTTPUpstreamOption:
		if value == "" || value == "true" || value == "false" {
			return nil
		}
		return ErrChannelSSOAllowHTTPUpstreamInvalid
	default:
		return nil
	}
}

// validateChannelSSOProxyDomain accepts a bare hostname or IP with an
// optional port. The proxy mints <label>.<domain> subdomains from it, so a
// scheme, path, wildcard, userinfo, or whitespace would make host matching
// ambiguous or unsafe.
func validateChannelSSOProxyDomain(raw string) error {
	if raw == "" {
		return nil
	}
	if raw != strings.TrimSpace(raw) {
		return ErrChannelSSOProxyDomainInvalid
	}
	if strings.Contains(raw, "://") || strings.ContainsAny(raw, "/\\?#*@,;\"'<>") {
		return ErrChannelSSOProxyDomainInvalid
	}
	if strings.ContainsFunc(raw, func(r rune) bool { return r <= 0x20 || r == 0x7f }) {
		return ErrChannelSSOProxyDomainInvalid
	}

	host, port := raw, ""
	switch {
	case strings.HasPrefix(raw, "["):
		// Bracketed IPv6 literal, optionally followed by :port.
		if h, p, err := net.SplitHostPort(raw); err == nil {
			host, port = h, p
		} else if !strings.HasSuffix(raw, "]") {
			return ErrChannelSSOProxyDomainInvalid
		} else {
			host = strings.TrimSuffix(strings.TrimPrefix(raw, "["), "]")
		}
	case strings.Count(raw, ":") == 1:
		h, p, err := net.SplitHostPort(raw)
		if err != nil {
			return ErrChannelSSOProxyDomainInvalid
		}
		host, port = h, p
	case strings.Count(raw, ":") > 1:
		// A bare IPv6 address is not accepted because the port separator
		// would be ambiguous; administrators can use [addr]:port.
		return ErrChannelSSOProxyDomainInvalid
	}

	if host == "" {
		return ErrChannelSSOProxyDomainInvalid
	}
	if net.ParseIP(host) == nil && !isDNSName(host) {
		return ErrChannelSSOProxyDomainInvalid
	}
	if port != "" {
		number, err := strconv.Atoi(port)
		if err != nil || number < 1 || number > 65535 {
			return ErrChannelSSOProxyDomainInvalid
		}
	}
	return nil
}

// isDNSName reports whether host is a syntactically valid DNS name: dot
// separated labels of 1-63 letters, digits, or hyphens, not starting or
// ending with a hyphen, and at most 253 characters in total.
func isDNSName(host string) bool {
	if len(host) == 0 || len(host) > 253 {
		return false
	}
	for label := range strings.SplitSeq(host, ".") {
		if len(label) == 0 || len(label) > 63 {
			return false
		}
		if label[0] == '-' || label[len(label)-1] == '-' {
			return false
		}
		for _, r := range label {
			isLetter := r >= 'a' && r <= 'z' || r >= 'A' && r <= 'Z'
			isDigit := r >= '0' && r <= '9'
			if !isLetter && !isDigit && r != '-' {
				return false
			}
		}
	}
	return true
}

// EffectiveProxyDomain returns the configured domain normalised for host
// matching, or "" when none is configured.
func (s *ChannelSSOSettings) EffectiveProxyDomain() string {
	return strings.ToLower(strings.TrimSpace(s.ProxyDomain))
}

// EffectiveScheme returns the configured scheme or "" when none is
// configured.
func (s *ChannelSSOSettings) EffectiveScheme() string {
	return strings.ToLower(strings.TrimSpace(s.Scheme))
}

// EffectiveSessionTTL returns the configured lifetime in seconds, or 0 when
// none is configured.
func (s *ChannelSSOSettings) EffectiveSessionTTL() int {
	if s.SessionTTL < 0 {
		return 0
	}
	return s.SessionTTL
}

// EffectiveSecret returns the configured encryption secret, or "" when none
// is configured. Callers must not log or return the value.
func (s *ChannelSSOSettings) EffectiveSecret() string {
	return strings.TrimSpace(s.Secret)
}
