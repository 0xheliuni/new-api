package system_setting

import (
	"strings"
	"testing"

	"github.com/QuantumNous/new-api/setting/config"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestIsChannelSSOOption(t *testing.T) {
	for _, key := range []string{
		ChannelSSOProxyDomainOption,
		ChannelSSOSchemeOption,
		ChannelSSOSessionTTLOption,
		ChannelSSOSecretOption,
		ChannelSSOAllowHTTPUpstreamOption,
	} {
		assert.True(t, IsChannelSSOOption(key), key)
	}
	assert.False(t, IsChannelSSOOption("oidc.enabled"))
	assert.False(t, IsChannelSSOOption("channel_sso.unknown"))
}

func TestValidateChannelSSOProxyDomain(t *testing.T) {
	valid := []string{
		"",
		"sso.example.com",
		"console.example.com:8443",
		"localhost",
		"127.0.0.1",
		"127.0.0.1:8080",
		"[::1]",
		"[::1]:8443",
		"a-b.example.co.uk",
	}
	for _, value := range valid {
		assert.NoError(t, ValidateChannelSSOOption(ChannelSSOProxyDomainOption, value), value)
	}

	invalid := []string{
		"https://sso.example.com",
		"sso.example.com/path",
		"*.example.com",
		" sso.example.com",
		"sso.example.com ",
		"sso example.com",
		"user@example.com",
		"sso.example.com:0",
		"sso.example.com:65536",
		"-sso.example.com",
		"sso-.example.com",
		"::1",
		"sso..example.com",
	}
	for _, value := range invalid {
		assert.ErrorIs(t, ValidateChannelSSOOption(ChannelSSOProxyDomainOption, value), ErrChannelSSOProxyDomainInvalid, value)
	}
}

func TestValidateChannelSSOScheme(t *testing.T) {
	for _, value := range []string{"", "https", "http"} {
		assert.NoError(t, ValidateChannelSSOOption(ChannelSSOSchemeOption, value), value)
	}
	for _, value := range []string{"HTTPS", "ftp", "https ", " http"} {
		assert.ErrorIs(t, ValidateChannelSSOOption(ChannelSSOSchemeOption, value), ErrChannelSSOSchemeInvalid, value)
	}
}

func TestValidateChannelSSOSessionTTL(t *testing.T) {
	for _, value := range []string{"", "60", "7200", "604800"} {
		assert.NoError(t, ValidateChannelSSOOption(ChannelSSOSessionTTLOption, value), value)
	}
	for _, value := range []string{"59", "604801", "abc", "-1", "3600.5"} {
		assert.ErrorIs(t, ValidateChannelSSOOption(ChannelSSOSessionTTLOption, value), ErrChannelSSOSessionTTLInvalid, value)
	}
}

func TestValidateChannelSSOSecret(t *testing.T) {
	minimum := strings.Repeat("s", ChannelSSOMinSecretLength)
	maximum := strings.Repeat("s", ChannelSSOMaxSecretLength)
	assert.NoError(t, ValidateChannelSSOOption(ChannelSSOSecretOption, ""))
	assert.NoError(t, ValidateChannelSSOOption(ChannelSSOSecretOption, minimum))
	assert.NoError(t, ValidateChannelSSOOption(ChannelSSOSecretOption, maximum))

	assert.ErrorIs(t, ValidateChannelSSOOption(ChannelSSOSecretOption, strings.Repeat("s", ChannelSSOMinSecretLength-1)), ErrChannelSSOSecretInvalid)
	assert.ErrorIs(t, ValidateChannelSSOOption(ChannelSSOSecretOption, strings.Repeat("s", ChannelSSOMaxSecretLength+1)), ErrChannelSSOSecretInvalid)
	assert.ErrorIs(t, ValidateChannelSSOOption(ChannelSSOSecretOption, " "+minimum), ErrChannelSSOSecretInvalid)
	assert.ErrorIs(t, ValidateChannelSSOOption(ChannelSSOSecretOption, minimum+" "), ErrChannelSSOSecretInvalid)
}

func TestValidateChannelSSOAllowHTTPUpstream(t *testing.T) {
	for _, value := range []string{"", "true", "false"} {
		assert.NoError(t, ValidateChannelSSOOption(ChannelSSOAllowHTTPUpstreamOption, value), value)
	}
	for _, value := range []string{"1", "0", "TRUE", "yes", "on", " true"} {
		assert.ErrorIs(t, ValidateChannelSSOOption(ChannelSSOAllowHTTPUpstreamOption, value), ErrChannelSSOAllowHTTPUpstreamInvalid, value)
	}
}

func TestChannelSSOSettingsPersistenceRoundTrip(t *testing.T) {
	settings := &ChannelSSOSettings{
		ProxyDomain:       "sso.example.com",
		Scheme:            "http",
		SessionTTL:        3600,
		Secret:            strings.Repeat("s", ChannelSSOMinSecretLength),
		AllowHTTPUpstream: true,
	}
	manager := config.NewConfigManager()
	manager.Register("channel_sso", settings)

	saved := make(map[string]string)
	require.NoError(t, manager.SaveToDB(func(key, value string) error {
		saved[key] = value
		return nil
	}))
	require.Equal(t, "sso.example.com", saved[ChannelSSOProxyDomainOption])
	require.Equal(t, "http", saved[ChannelSSOSchemeOption])
	require.Equal(t, "3600", saved[ChannelSSOSessionTTLOption])
	require.Equal(t, settings.Secret, saved[ChannelSSOSecretOption])
	require.Equal(t, "true", saved[ChannelSSOAllowHTTPUpstreamOption])

	settings.ProxyDomain = ""
	settings.Scheme = ""
	settings.SessionTTL = 0
	settings.Secret = ""
	settings.AllowHTTPUpstream = false
	require.NoError(t, manager.LoadFromDB(saved))
	assert.Equal(t, "sso.example.com", settings.EffectiveProxyDomain())
	assert.Equal(t, "http", settings.EffectiveScheme())
	assert.Equal(t, 3600, settings.EffectiveSessionTTL())
	assert.Equal(t, strings.Repeat("s", ChannelSSOMinSecretLength), settings.EffectiveSecret())
	assert.True(t, settings.AllowHTTPUpstream)
}
