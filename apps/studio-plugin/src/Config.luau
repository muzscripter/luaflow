-- Filled in when the plugin file is downloaded from shipLua; https://shiplua.com otherwise.
local DEFAULT_SITE = "https://shiplua.com"

local function filled(value: string, fallback: string): string
	if string.sub(value, 1, 2) == "__" or value == "" then
		return fallback
	end
	return value
end

-- Windows install is two steps (save the installer, then run it). Never "irm ... | iex":
-- Windows Security blocks running a download in memory, even a clean one.
local function windowsCliInstall(site: string): string
	local file = "$env:TEMP\\shiplua-install.ps1"
	return "irm " .. site .. "/cli/install.ps1 -OutFile " .. file .. "\npowershell -ExecutionPolicy Bypass -File " .. file
end

return {
	windowsCliInstall = windowsCliInstall,
	windowsInstallNote = "Two steps: the first downloads the installer and prints nothing, the second runs it.",
	apiBase = filled("__SHIPLUA_API_BASE__", DEFAULT_SITE),
	siteBase = filled("__SHIPLUA_SITE_BASE__", DEFAULT_SITE),
	version = "__SHIPLUA_VERSION__",
	-- The shipLua CLI listens here for the plugin when "Connect AI tools" is on.
	bridgePort = 47615,
}
