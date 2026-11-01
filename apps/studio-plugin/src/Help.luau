-- Install help in the panel: what the shipLua CLI needs, and fixes for what usually goes wrong.
-- The text matches the dashboard and the docs (INSTALL_REQUIREMENTS and INSTALL_TROUBLESHOOTING
-- in the contracts package); a test keeps them equal.
local Ui = require(script.Parent.Ui)

local Help = {}

Help.REQUIREMENTS = {
	{
		title = "Node.js 20 or newer",
		steps = {
			"Check with `node -v` in a terminal; it should say v20 or higher.",
			"Windows: run `winget install OpenJS.NodeJS.LTS` in PowerShell. Mac: `brew install node`, or the LTS installer from https://nodejs.org. Then open a new terminal.",
		},
	},
	{
		title = "PowerShell on Windows",
		steps = {
			"It comes with Windows: Start menu, type PowerShell.",
		},
	},
	{
		title = "HTTP requests on in Roblox Studio",
		steps = {
			"Studio asks the first time the plugin connects; choose Allow.",
			"Or: Home › Game Settings › Security › Allow HTTP Requests.",
		},
	},
}

Help.TROUBLESHOOTING = {
	{
		title = "Blocked by Windows Security?",
		steps = {
			"Use the two-step install: the first command saves the installer and prints nothing, the second runs it.",
			"This can be a false positive. Keep Windows Security turned on.",
			"Open Protection history in Windows Security and note the detection name.",
			"Update security definitions, then retry the official download.",
			"Still blocked? Stop and contact shipLua support with the detection name.",
		},
	},
	{
		title = "“irm is not recognized” or “running scripts is disabled”",
		steps = {
			"Run the commands in PowerShell, not Command Prompt.",
			"If scripts are disabled for your account, run `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`, answer Y, then try again.",
		},
	},
	{
		title = "“shiplua is not recognized” after installing",
		steps = {
			"Close the terminal and open a new one: the installer added shipLua to your PATH, and only new windows see it.",
			"On Windows, check that %USERPROFILE%\\.shiplua\\bin is in your user Path.",
		},
	},
	{
		title = "macOS or Linux: “command not found: shiplua”",
		steps = {
			"Add it to your PATH: `echo 'export PATH=\"$HOME/.shiplua/bin:$PATH\"' >> ~/.zshrc` (or ~/.bashrc), then open a new terminal.",
		},
	},
	{
		title = "Node is missing or too old",
		steps = {
			"The installer says so and stops. Install the LTS version from https://nodejs.org, open a new terminal, and run the install again.",
		},
	},
	{
		title = "Checksum or download failed",
		steps = {
			"Run the install again; nothing was installed.",
			"If it keeps failing, a proxy, VPN or antivirus may be changing downloads: try another network or pause the VPN.",
		},
	},
	{
		title = "`npm i -g shiplua` doesn’t work",
		steps = {
			"There is no npm package. Use the install commands from shipLua (the two Windows steps, or the curl line on macOS and Linux).",
		},
	},
	{
		title = "shipLua doesn’t show up in Codex, Claude Code or Cursor",
		steps = {
			"Restart the AI tool after adding shiplua-mcp; most read their MCP settings only at start.",
			"Check the config is in the right file (see the settings for your tool) and that `shiplua --version` works in a new terminal.",
			"On Windows, use the `cmd /c shiplua-mcp` form.",
		},
	},
	{
		title = "The plugin can’t reach the CLI",
		steps = {
			"Make sure `shiplua bridge` (or your AI tool with shiplua-mcp) is running, and enter the code it shows in shipLua panel › Agent.",
			"Turn on HTTP requests in Studio (Game Settings › Security).",
			"If a firewall asks about Node.js, allow it on private networks; the bridge only listens on this computer (127.0.0.1).",
		},
	},
}

local function list(body: Instance, items: { any })
	for _, item in items do
		local card = Ui.card(body)
		Ui.text(card, item.title, { bold = true, size = 13 })
		for _, step in item.steps do
			Ui.text(card, "• " .. step, { size = 12, dim = true })
		end
	end
end

function Help.draw(body: Instance, siteBase: string, onBack: () -> ())
	Ui.section(body, "Install help", "What the shipLua CLI needs, and fixes for common problems.")
	Ui.text(body, "Requirements", { bold = true, size = 13 })
	list(body, Help.REQUIREMENTS)
	Ui.text(body, "Troubleshooting", { bold = true, size = 13 })
	list(body, Help.TROUBLESHOOTING)
	Ui.text(body, "More: " .. siteBase .. "/docs/install-help", { size = 12, dim = true })
	Ui.button(body, "Back", onBack)
end

return Help
