-- Filled in when the plugin file is downloaded from shipLua; https://shiplua.com otherwise.
local DEFAULT_SITE = "https://shiplua.com"

local function filled(value: string, fallback: string): string
	if string.sub(value, 1, 2) == "__" or value == "" then
		return fallback
	end
	return value
end

return {
	apiBase = filled("__SHIPLUA_API_BASE__", DEFAULT_SITE),
	siteBase = filled("__SHIPLUA_SITE_BASE__", DEFAULT_SITE),
	version = "__SHIPLUA_VERSION__",
	-- The shipLua CLI listens here for the plugin when "Connect AI tools" is on.
	bridgePort = 47615,
}
