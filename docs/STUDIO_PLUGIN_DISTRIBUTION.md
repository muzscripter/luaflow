# Studio plugin: Creator Store distribution

Status: evaluation, nothing built. Nothing below was checked against official Roblox
documentation from this repo; every Roblox claim is marked **unverified** and must be checked
before anyone builds on it (CLAUDE.md rule).

## Today

Members install a file (`ShipLua.rbxmx`) with a one-line command or a download. Studio does not
update file installs. The plugin therefore checks `/studio/version` itself (on load and every
4 hours) and shows an "Update available" notice. The API stores the version each Studio reports
(`x-shiplua-plugin` header, `studio_tokens.plugin_version`) and Settings shows "Installed x ·
Latest y" per connected Studio.

## What Creator Store distribution would need (all unverified)

- A Roblox account or group that owns the plugin, and the plugin published from Studio as a
  plugin asset, which gives an asset id.
- Roblox moderation review of the published asset, and possibly identity or payment-info
  requirements for the publisher. Review time and rules unverified.
- Free plugins only need the asset to be public; paid plugins and the revenue share are a
  separate setup. We would ship it free. Cost to us: expected none beyond maintaining the account.
- Plugins installed from the Creator Store are said to update automatically in Studio when the
  owner publishes a new version. Timing and whether Studio asks first: unverified.
- Creator Store plugins run under Studio's normal plugin permission prompts. Our plugin uses
  `HttpService` to the shipLua API and a local port for the CLI bridge. Whether either is
  restricted or reviewed for store plugins: unverified.
- Source: the store asset is published from a Studio session, not uploaded as a file by API
  (an Open Cloud upload path for plugins may exist; unverified), so releases would become a
  manual step unless that is confirmed.

## Effects on our install flow

- The one-line installer writes `ShipLua.rbxmx` into the local Plugins folder. A person who has
  both the store copy and the local file would load the plugin twice. The installer and
  `/download` would need to tell people to pick one, and the plugin may need to detect a
  duplicate.
- The plugin's `Config.luau` is filled in at download time with the API address
  (`__SHIPLUA_API_BASE__`). A store copy cannot be personalised per download, so it would use
  the default production address. Self-hosted or staging users stay on the file install, which
  already supports a saved server setting.
- The version banner stays useful: Creator Store updates and the file install may differ in
  version, and the dashboard "Installed / Latest" shows the truth either way.

## Recommendation

Keep the file install as the primary path for now. It gives us instant releases, the CLI bridge
and the personalised address, and the in-plugin notice plus the dashboard now cover the
"stuck on an old version" problem. Start a Creator Store listing only as a second, optional
path after someone verifies the points above against the official Roblox documentation and
confirms that a release can be published without a manual Studio step. If we do list it, the
download page should say which method to use and the plugin should warn about a duplicate
install.
