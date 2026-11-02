-- shipLua for Roblox Studio: check the open place's scripts, ask the assistant, review AI fix
-- suggestions, set up funnels and A/B tests, and let your own AI tool work in the place with
-- your approval, from a panel inside Studio. Sign-in uses a short code you approve on the
-- shipLua website, so the plugin never sees your password and never asks for your Roblox cookie.
local HttpService = game:GetService("HttpService")
local ChangeHistoryService = game:GetService("ChangeHistoryService")
local ScriptEditorService = game:GetService("ScriptEditorService")

local root = script
local Config = require(root.Config)

local SETTING_TOKEN = "ShipLuaToken"
local SETTING_SERVER = "ShipLuaServer"
local SETTING_OPENED = "ShipLuaOpenedOnce"
local POLL_SECONDS = 3

-- ───────────── Panel ─────────────

local toolbar = plugin:CreateToolbar("shipLua")
local toggle = toolbar:CreateButton("ShipLuaPanel", "Open the shipLua panel: check scripts, set up funnels and work with your AI tool", "", "Open shipLua")
toggle.ClickableWhenViewportHidden = true

local info = DockWidgetPluginGuiInfo.new(Enum.InitialDockState.Right, false, false, 360, 600, 300, 320)
local widget = plugin:CreateDockWidgetPluginGui("ShipLuaPanel", info)
widget.Title = "shipLua v" .. Config.version
widget.Name = "ShipLua"

toggle.Click:Connect(function()
	widget.Enabled = not widget.Enabled
end)
widget:GetPropertyChangedSignal("Enabled"):Connect(function()
	toggle:SetActive(widget.Enabled)
end)

-- Open the panel once on the first run, so it is found even if the toolbar button is missed.
if plugin:GetSetting(SETTING_OPENED) ~= true then
	plugin:SetSetting(SETTING_OPENED, true)
	widget.Enabled = true
end

-- Until the first draw, the panel says it is starting. If a module cannot load (a broken or
-- half-written install), the reason stays on screen instead of an empty panel.
local starting = Instance.new("TextLabel")
starting.Name = "Starting"
starting.Size = UDim2.fromScale(1, 1)
starting.BackgroundTransparency = 1
starting.TextColor3 = Color3.fromRGB(170, 170, 170)
starting.TextSize = 14
starting.TextWrapped = true
starting.Text = "Starting shipLua…"
starting.Parent = widget

local modules: { [string]: any } = {}
local loaded, loadError = pcall(function()
	for _, name in { "Api", "Snapshot", "Ui", "Agent", "Assistant", "Guide", "Tour", "Help", "Changes", "Highlight", "Funnels", "PlaceTools", "Sdk", "Tests", "AgentTeam" } do
		local module = root:FindFirstChild(name)
		if not module then
			error("the " .. name .. " part of the plugin is missing")
		end
		modules[name] = require(module)
	end
end)
if not loaded then
	local reason = tostring(loadError)
	warn("[shipLua] The plugin could not start: " .. reason)
	starting.TextXAlignment = Enum.TextXAlignment.Left
	starting.TextYAlignment = Enum.TextYAlignment.Top
	starting.Text = "shipLua could not start.\n\n"
		.. reason
		.. "\n\nReinstall the plugin with the command at " .. Config.siteBase .. "/install, then restart Studio. If it keeps happening, send this text to support@shiplua.com."
	return
end
local Api = modules.Api
local Snapshot = modules.Snapshot
local Ui = modules.Ui
local Agent = modules.Agent
local Assistant = modules.Assistant
local Guide = modules.Guide
local Tour = modules.Tour
local Help = modules.Help
local Changes = modules.Changes
local Highlight = modules.Highlight
local Funnels = modules.Funnels
local PlaceTools = modules.PlaceTools
local Sdk = modules.Sdk
local Tests = modules.Tests
local AgentTeam = modules.AgentTeam

local function server(): string
	local saved = plugin:GetSetting(SETTING_SERVER)
	if type(saved) == "string" and saved ~= "" then
		return saved
	end
	return Config.apiBase
end

local token: string? = nil
do
	local saved = plugin:GetSetting(SETTING_TOKEN)
	if type(saved) == "string" and saved ~= "" then
		token = saved
	end
end

local api = Api.new(server(), function()
	return token
end)

local function saveToken(value: string?)
	token = value
	plugin:SetSetting(SETTING_TOKEN, value or "")
end

-- One chat, laid out like Claudio's Chat page: the status bar (Agents, the chat's title, settings,
-- New) on the panel colour, a quiet line with the game, the messages, and the input bar pinned at
-- the bottom with the mode, the model and the usage ring under it. Signed out, the messages area
-- fills the panel.
local root = Instance.new("Frame")
root.Name = "ChatPage"
root.Size = UDim2.fromScale(1, 1)
root.BackgroundColor3 = Ui.C.bg
root.BorderSizePixel = 0
root.Parent = widget
starting:Destroy()

local column = Instance.new("Frame")
column.Name = "Content"
column.Size = UDim2.fromScale(1, 1)
column.BackgroundTransparency = 1
column.Parent = root
do
	local layout = Instance.new("UIListLayout")
	layout.SortOrder = Enum.SortOrder.LayoutOrder
	layout.HorizontalFlex = Enum.UIFlexAlignment.Fill
	layout.Parent = column
end

-- Claudio's StatusBar: panel colour, 8 × 6 padding, 6 px gaps. Its children are drawn by
-- renderTopBar.
local topBar = Instance.new("Frame")
topBar.Name = "StatusBar"
topBar.Size = UDim2.fromScale(1, 0)
topBar.AutomaticSize = Enum.AutomaticSize.Y
topBar.BorderSizePixel = 0
topBar.LayoutOrder = 1
topBar.Parent = column
Ui.padding(topBar, 8, 6)
Ui.hlist(topBar, 6)

-- The game this Studio works on, and what to do when it isn't in shipLua yet, in one line.
local contextBar = Instance.new("Frame")
contextBar.Name = "Context"
contextBar.Size = UDim2.fromScale(1, 0)
contextBar.AutomaticSize = Enum.AutomaticSize.Y
contextBar.BackgroundTransparency = 1
contextBar.LayoutOrder = 2
contextBar.Parent = column
Ui.padding(contextBar, 10, 5, 10, 1)
Ui.hlist(contextBar, 6)

local contextMark = Instance.new("Frame")
contextMark.Size = UDim2.fromOffset(8, 8)
contextMark.BackgroundColor3 = Ui.BRAND
contextMark.BorderSizePixel = 0
contextMark.LayoutOrder = 1
contextMark.Parent = contextBar
Ui.corner(contextMark, 4)

local contextLine = Instance.new("TextLabel")
contextLine.Size = UDim2.fromOffset(0, 16)
contextLine.BackgroundTransparency = 1
contextLine.TextXAlignment = Enum.TextXAlignment.Left
contextLine.TextTruncate = Enum.TextTruncate.AtEnd
contextLine.TextSize = Ui.SMALL
contextLine.FontFace = Ui.FONT
contextLine.Text = ""
contextLine.LayoutOrder = 2
contextLine.Parent = contextBar
Ui.fill(contextLine)

local placeAction = Instance.new("TextButton")
placeAction.AutomaticSize = Enum.AutomaticSize.X
placeAction.Size = UDim2.fromOffset(0, 16)
placeAction.BackgroundTransparency = 1
placeAction.AutoButtonColor = false
placeAction.TextSize = Ui.SMALL
placeAction.FontFace = Ui.MEDIUM
placeAction.Text = ""
placeAction.Visible = false
placeAction.LayoutOrder = 3
placeAction.Parent = contextBar

-- Claudio's MessageList: the background colour, 8 px padding and gaps.
local body = Instance.new("ScrollingFrame")
body.Name = "MessageList"
body.Size = UDim2.fromScale(1, 0)
body.BorderSizePixel = 0
body.ScrollBarThickness = 6
body.CanvasSize = UDim2.new(0, 0, 0, 0)
body.AutomaticCanvasSize = Enum.AutomaticSize.Y
body.ScrollingDirection = Enum.ScrollingDirection.Y
body.VerticalScrollBarInset = Enum.ScrollBarInset.ScrollBar
body.LayoutOrder = 3
local layout = Instance.new("UIListLayout")
layout.SortOrder = Enum.SortOrder.LayoutOrder
layout.Padding = UDim.new(0, 8)
layout.Parent = body
local padding = Instance.new("UIPadding")
padding.PaddingLeft = UDim.new(0, 8)
padding.PaddingRight = UDim.new(0, 8)
padding.PaddingTop = UDim.new(0, 8)
padding.PaddingBottom = UDim.new(0, 8)
padding.Parent = body
body.Parent = column

-- Claudio's InputBar: panel colour, the text box on the input colour with a round send button
-- pinned to its right, and a row of tools under it. The box keeps its instance across redraws,
-- so a half-typed message is never lost.
local inputBar = Instance.new("Frame")
inputBar.Name = "InputBar"
inputBar.Size = UDim2.fromScale(1, 0)
inputBar.AutomaticSize = Enum.AutomaticSize.Y
inputBar.BorderSizePixel = 0
inputBar.LayoutOrder = 4
inputBar.Parent = column
Ui.padding(inputBar, 8, 6, 8, 8)
do
	local stack = Instance.new("UIListLayout")
	stack.SortOrder = Enum.SortOrder.LayoutOrder
	stack.HorizontalFlex = Enum.UIFlexAlignment.Fill
	stack.Padding = UDim.new(0, 6)
	stack.Parent = inputBar
end

local inputField = Instance.new("Frame")
inputField.Name = "Row"
inputField.Size = UDim2.fromScale(1, 0)
inputField.AutomaticSize = Enum.AutomaticSize.Y
inputField.BorderSizePixel = 0
inputField.LayoutOrder = 2
inputField.Parent = inputBar
Ui.corner(inputField, 4)
Ui.padding(inputField, 8, 5, 5, 5)
Ui.hlist(inputField, 6, Enum.VerticalAlignment.Bottom)

local inputBox = Instance.new("TextBox")
inputBox.Name = "Draft"
inputBox.Size = UDim2.fromOffset(0, 20)
inputBox.AutomaticSize = Enum.AutomaticSize.Y
inputBox.BackgroundTransparency = 1
inputBox.ClearTextOnFocus = false
inputBox.MultiLine = false
inputBox.TextWrapped = true
inputBox.TextXAlignment = Enum.TextXAlignment.Left
inputBox.TextYAlignment = Enum.TextYAlignment.Top
inputBox.PlaceholderText = "Ask shipLua, or type / for commands"
inputBox.Text = ""
inputBox.TextSize = Ui.TEXT
inputBox.FontFace = Ui.FONT
inputBox.LayoutOrder = 1
inputBox.Parent = inputField
Ui.fill(inputBox)

local sendButton = Instance.new("TextButton")
sendButton.Name = "Send"
sendButton.Size = UDim2.fromOffset(20, 20)
sendButton.Text = Ui.ICONS.Send
sendButton.TextSize = 13
sendButton.FontFace = Ui.ICON_FONT
sendButton.BorderSizePixel = 0
sendButton.AutoButtonColor = true
sendButton.LayoutOrder = 2
sendButton.Parent = inputField
Ui.corner(sendButton, 10)
local sendStroke = Instance.new("UIStroke")
sendStroke.ApplyStrokeMode = Enum.ApplyStrokeMode.Border
sendStroke.Parent = sendButton

-- Under the box: +, the approval mode, then the model and the usage ring on the right. Drawn
-- by renderTools, because they change with the chat.
local toolsRow = Instance.new("Frame")
toolsRow.Name = "Tools"
toolsRow.Size = UDim2.fromScale(1, 0)
toolsRow.AutomaticSize = Enum.AutomaticSize.Y
toolsRow.BackgroundTransparency = 1
toolsRow.LayoutOrder = 3
toolsRow.Parent = inputBar
Ui.hlist(toolsRow, 8)

-- Claudio's popup menu: it opens above the input bar for the / commands, the modes and the models.
local popup = Instance.new("Frame")
popup.Name = "Menu"
popup.AnchorPoint = Vector2.new(0, 1)
popup.Size = UDim2.new(1, -16, 0, 0)
popup.AutomaticSize = Enum.AutomaticSize.Y
popup.BorderSizePixel = 0
popup.Visible = false
popup.ZIndex = 40
popup.Parent = root
do
	Ui.corner(popup, 6)
	local stroke = Instance.new("UIStroke")
	stroke.Name = "Stroke"
	stroke.Parent = popup
	local stack = Instance.new("UIListLayout")
	stack.SortOrder = Enum.SortOrder.LayoutOrder
	stack.Padding = UDim.new(0, 2)
	stack.Parent = popup
	Ui.padding(popup, 4, 4)
end
local function placePopup()
	popup.Position = UDim2.new(0, 8, 1, -(inputBar.AbsoluteSize.Y - 2))
end
inputBar:GetPropertyChangedSignal("AbsoluteSize"):Connect(placePopup)
task.defer(placePopup)

type PopupItem = { label: string, detail: string?, current: boolean?, heading: boolean?, pick: () -> () }

local function hidePopup()
	popup.Visible = false
	for _, child in popup:GetChildren() do
		if child:IsA("GuiObject") then
			child:Destroy()
		end
	end
end

local function showPopup(items: { PopupItem }, heading: string?)
	hidePopup()
	if #items == 0 then
		return
	end
	if heading then
		local title = Instance.new("TextLabel")
		title.BackgroundTransparency = 1
		title.Size = UDim2.fromScale(1, 0)
		title.AutomaticSize = Enum.AutomaticSize.Y
		title.TextXAlignment = Enum.TextXAlignment.Left
		title.Text = heading
		title.TextSize = Ui.SMALL
		title.FontFace = Ui.FONT
		title.TextColor3 = Ui.C.fg2
		title.LayoutOrder = 0
		title.ZIndex = 41
		Ui.padding(title, 8, 2, 8, 2)
		title.Parent = popup
	end
	for index, item in items do
		local row = Instance.new("TextButton")
		row.LayoutOrder = index
		row.Size = UDim2.fromScale(1, 0)
		row.AutomaticSize = Enum.AutomaticSize.Y
		row.BackgroundColor3 = Ui.C.button
		row.BackgroundTransparency = 1
		row.AutoButtonColor = false
		row.Text = ""
		row.ZIndex = 41
		Ui.corner(row, 4)
		Ui.padding(row, 8, 4)
		Ui.hlist(row, 6)
		row.MouseEnter:Connect(function()
			row.BackgroundTransparency = 0
		end)
		row.MouseLeave:Connect(function()
			row.BackgroundTransparency = 1
		end)
		local label = Instance.new("TextLabel")
		label.BackgroundTransparency = 1
		label.Size = UDim2.fromOffset(0, 18)
		label.TextXAlignment = Enum.TextXAlignment.Left
		label.TextTruncate = Enum.TextTruncate.AtEnd
		label.RichText = true
		label.TextSize = Ui.SMALL
		label.FontFace = Ui.FONT
		label.TextColor3 = Ui.C.fg
		local detail = if item.detail then "  <font color=\"#" .. Ui.C.fg2:ToHex() .. "\">" .. item.detail .. "</font>" else ""
		label.Text = "<font weight=\"medium\">" .. item.label .. "</font>" .. detail
		label.LayoutOrder = 1
		label.ZIndex = 42
		label.Parent = row
		Ui.fill(label)
		if item.current then
			local check = Ui.icon(row, Ui.ICONS.Chosen, Ui.SMALL, Ui.C.brand)
			check.LayoutOrder = 2
			check.ZIndex = 42
		end
		row.Activated:Connect(function()
			hidePopup()
			item.pick()
		end)
		row.Parent = popup
	end
	placePopup()
	popup.Visible = true
end

-- Escapes text that goes into a RichText label.
local function plainText(text: string): string
	return (string.gsub(string.gsub(string.gsub(text, "&", "&amp;"), "<", "&lt;"), ">", "&gt;"))
end

-- Claudio's send button: filled in the main colour once there is something to send, otherwise
-- an outlined circle.
local function paintSend()
	local ready = string.find(inputBox.Text, "%S") ~= nil
	sendButton.BackgroundColor3 = Ui.C.brand
	sendButton.BackgroundTransparency = if ready then 0 else 1
	sendButton.TextColor3 = if ready then Ui.C.onBrand else Ui.C.fg2
	sendStroke.Color = Ui.C.line
	sendStroke.Transparency = if ready then 1 else 0
end

-- Colours of the parts that live across redraws; called on start and when the theme changes.
local function paintChrome()
	root.BackgroundColor3 = Ui.C.bg
	topBar.BackgroundColor3 = Ui.C.surface
	body.BackgroundColor3 = Ui.C.bg
	body.ScrollBarImageColor3 = Ui.C.line
	contextLine.TextColor3 = Ui.C.fg2
	placeAction.TextColor3 = Ui.C.brand
	inputBar.BackgroundColor3 = Ui.C.surface
	inputField.BackgroundColor3 = Ui.C.input
	inputBox.TextColor3 = Ui.C.fg
	inputBox.PlaceholderColor3 = Ui.C.fg2
	paintSend()
	popup.BackgroundColor3 = Ui.C.input
	local stroke = popup:FindFirstChild("Stroke") :: UIStroke?
	if stroke then
		stroke.Color = Ui.C.button
	end
	hidePopup()
end
paintChrome()
inputBox:GetPropertyChangedSignal("Text"):Connect(paintSend)

-- Shows the status bar and input bar only when signed in; signed out the messages fill the panel.
-- The messages take the height the bars leave. Sized from the bars' heights, not with a
-- UIFlexItem: Studio left a Fill flex item at zero height here, and Ui.clear removed it on every
-- redraw, so the whole panel drew empty (0.16.0 to 0.17.1).
local function sizeBody()
	local used = 0
	for _, bar in { topBar, contextBar, inputBar } do
		if bar.Visible then
			used += bar.AbsoluteSize.Y
		end
	end
	body.Size = UDim2.new(1, 0, 1, -used)
end
for _, bar in { topBar, contextBar, inputBar } do
	bar:GetPropertyChangedSignal("AbsoluteSize"):Connect(sizeBody)
	bar:GetPropertyChangedSignal("Visible"):Connect(sizeBody)
end

local function layoutChrome(chat: boolean)
	topBar.Visible = chat
	contextBar.Visible = chat
	inputBar.Visible = chat
	if not chat then
		hidePopup()
	end
	sizeBody()
end

-- ───────────── State ─────────────

type Link = {
	org: { id: string, name: string },
	project: { id: string, name: string },
	user: { displayName: string },
	role: string,
	canAudit: boolean,
	canAsk: boolean,
	canReview: boolean?,
	dashboardUrl: string,
}

local link: Link? = nil
local view = "loading" -- loading | signedOut | pairing | home | offline
-- While offline: why, and when the next try is (os.clock()).
local offline = { message = "", retryAt = 0, tries = 0 }
local tab = "home" -- home | check | ask | fix | grow | agent | assistant | settings | help
local lastQuestion: string? = nil
local growTab = "funnels" -- funnels | tests
local busy = false
local status: string? = nil
local errorText: string? = nil
local pairingCode: string? = nil
local pairingUrl: string? = nil
local pairingSerial = 0
local report: any = nil
local scriptsByPath: { [string]: LuaSourceContainer } = {}
local answer: any = nil
local review: any = nil
local reviewSerial = 0
-- Sending scripts to the AI is opt-in and remembered per Studio install.
local SETTING_AI_REVIEW = "ShipLuaAiReview"
local aiReview = plugin:GetSetting(SETTING_AI_REVIEW) == true

-- AI fix suggestions: the problems to pick from, the current run, and what happened to each edit.
local fixSignals: any = nil
local fixAvailable = true
local fixLoading = false
local fix: any = nil
local fixSerial = 0
local fixScripts: { [string]: LuaSourceContainer } = {}
local fixConfirm: number? = nil
local fixNotes: { [number]: string } = {}

type Update = { version: string, windows: string?, mac: string? }
local update: Update? = nil

local render: () -> ()

local function setError(message: string?)
	errorText = message
	render()
end

-- ───────────── Updates ─────────────

local function versionParts(value: string): { number }
	local parts = {}
	for part in string.gmatch(value, "%d+") do
		table.insert(parts, tonumber(part) :: number)
	end
	return parts
end

local function isNewer(remote: string, current: string): boolean
	local a, b = versionParts(remote), versionParts(current)
	for index = 1, math.max(#a, #b) do
		local x, y = a[index] or 0, b[index] or 0
		if x ~= y then
			return x > y
		end
	end
	return false
end

-- Studio sessions run for days: look again every few hours, not only when the plugin loads.
local UPDATE_CHECK_SECONDS = 4 * 60 * 60

local SETTING_UPDATE_DISMISSED = "ShipLuaUpdateDismissed"

local function checkForUpdate()
	local latest = Api.getJson(string.gsub(Config.siteBase, "/+$", "") .. "/studio/version")
	if type(latest) ~= "table" or type(latest.version) ~= "string" then
		return
	end
	if not isNewer(latest.version, Config.version) or (update and update.version == latest.version) then
		return
	end
	-- A dismissed version stays dismissed, also after Studio restarts.
	if plugin:GetSetting(SETTING_UPDATE_DISMISSED) == latest.version then
		return
	end
	local install = if type(latest.install) == "table" then latest.install else {}
	update = {
		version = latest.version,
		windows = if type(install.windows) == "string" then install.windows else nil,
		mac = if type(install.mac) == "string" then install.mac else nil,
	}
	render()
end

local function renderUpdate()
	local current = update :: Update
	local card = Ui.card(body, Ui.C.brand)
	Ui.text(card, "Update available: shipLua " .. current.version, { bold = true })
	-- Plugins cannot open a browser, so the download page is a link to copy.
	Ui.text(card, "You have " .. Config.version .. ". Copy this link to download the new plugin:", { size = 12, dim = true })
	Ui.copyable(card, string.gsub(Config.siteBase, "/+$", "") .. "/download#download", true)
	Ui.text(card, "Studio updates by itself only plugins installed from the Creator Store. If you installed from a file, replace ShipLua.rbxmx in your Plugins folder (or run the command below), then restart Studio: close every Studio window and open it again.", { size = 11, dim = true })
	if current.windows then
		Ui.text(card, "Windows (PowerShell)", { size = 11, dim = true })
		Ui.copyable(card, current.windows, true)
		Ui.text(card, "Windows Security blocked the install? This can be a false positive. Keep Windows Security enabled. Check Protection history for the detection name, update security definitions, and retry the official download. If it is still blocked, stop and contact shipLua support with the detection name.", { size = 12, dim = true })
	end
	if current.mac then
		Ui.text(card, "macOS (Terminal)", { size = 11, dim = true })
		Ui.copyable(card, current.mac, true)
	end
	Ui.button(card, "Dismiss", function()
		plugin:SetSetting(SETTING_UPDATE_DISMISSED, current.version)
		update = nil
		render()
	end)
end

-- ───────────── Open place ─────────────

-- What the server says about the place open in Studio: linked, another experience, waiting to be
-- added on the website, or unpublished. Reporting only suggests; a person adds it on the website.
local placeStatus: any = nil

local function reportPlace()
	local response = api:request("POST", "/studio/place", {
		placeId = math.max(game.PlaceId, 0),
		universeId = math.max(game.GameId, 0),
		placeName = string.sub(game.Name, 1, 100),
	})
	if response.ok and type(response.body) == "table" then
		placeStatus = response.body
		if placeStatus.status == "switched" then
			-- The server moved this Studio to the open place's experience; pick up the new link.
			local me = api:request("GET", "/studio/me")
			if me.ok and type(me.body) == "table" then
				link = me.body.link
			end
		end
		render()
	end
end

-- What the context line's "Add ›" opens: one short card. Plugins cannot open a browser, so the
-- page is a link to copy. Reporting only suggests; a person adds the game on the website.
local placeOpen = false
local function renderPlaceStatus()
	local current = placeStatus
	if not placeOpen or type(current) ~= "table" then
		return
	end
	local card = Ui.card(body)
	local canAdd = link ~= nil and (link.role == "OWNER" or link.role == "ADMIN")
	if current.status == "proposed" then
		if canAdd then
			Ui.text(card, "Add this game to shipLua", { medium = true })
			Ui.text(card, "It's waiting in Games on the website. Copy the link, open it and press Add.", { size = 12, dim = true })
		else
			Ui.text(card, "Ask an owner to add this game", { medium = true })
			Ui.text(card, "It's waiting in Games on the website. Send them this link:", { size = 12, dim = true })
		end
		Ui.copyable(card, current.reviewUrl or "")
	elseif current.status == "other_experience" and type(current.project) == "table" then
		Ui.text(card, "This place belongs to " .. tostring(current.project.name), { medium = true })
		Ui.text(card, "Checks from here still go to " .. (link and link.project.name or "the connected experience") .. ". Turn on auto-switch in shipLua Settings, Studio tab, or sign out and connect again.", { size = 12, dim = true })
	elseif current.status == "unpublished" then
		Ui.text(card, "This place isn't published yet", { medium = true })
		Ui.text(card, "Publish it once (File, Publish to Roblox) and shipLua can add it as its own experience.", { size = 12, dim = true })
	else
		card:Destroy()
	end
end

-- ───────────── Sign in ─────────────

-- No answer, or the server itself failing (Render restarting, a deploy): the token is still
-- good, so wait and try again instead of signing the person out.
local function unreachable(response: any): boolean
	return response.status == 0 or response.status >= 500
end

local function goOffline(message: string)
	offline.tries += 1
	offline.message = message
	-- 5 s, 10 s, 20 s, then every 30 s.
	offline.retryAt = os.clock() + math.min(5 * 2 ^ (offline.tries - 1), 30)
	view = "offline"
	render()
end

local function checkSignedIn()
	if not token then
		view = "signedOut"
		render()
		return
	end
	if view ~= "home" and view ~= "offline" then
		view = "loading"
		render()
	end
	local response = api:request("GET", "/studio/me")
	if response.ok then
		local first = view ~= "home"
		local before = if link then HttpService:JSONEncode(link) else nil
		link = response.body.link
		offline.tries = 0
		if first then
			view = "home"
			errorText = nil
			task.spawn(reportPlace)
		elseif before == HttpService:JSONEncode(link) then
			-- Nothing changed: leave the panel alone so a half-typed field keeps its text.
			return
		end
	elseif response.status == 401 then
		saveToken(nil)
		link = nil
		view = "signedOut"
		errorText = response.message
	elseif unreachable(response) then
		goOffline(response.message)
		return
	else
		errorText = response.message
	end
	render()
end

local function startPairing()
	errorText = nil
	busy = true
	render()
	local placeId = if game.PlaceId > 0 then game.PlaceId else nil
	local response = api:request("POST", "/studio/pairings", {
		placeName = string.sub(game.Name, 1, 100),
		placeId = placeId,
		-- Lets the website offer this game as a new experience, or pick the one that has it.
		universeId = if game.GameId > 0 then game.GameId else nil,
		pluginVersion = Config.version,
	})
	busy = false
	if not response.ok then
		setError(response.message)
		return
	end
	pairingCode = response.body.userCode
	pairingUrl = response.body.verifyUrl
	view = "pairing"
	render()

	pairingSerial += 1
	local serial = pairingSerial
	local deviceCode = response.body.deviceCode
	local interval = math.max(response.body.intervalSeconds or POLL_SECONDS, 2)
	local deadline = os.clock() + (response.body.expiresInSeconds or 600)
	task.spawn(function()
		while serial == pairingSerial and os.clock() < deadline do
			task.wait(interval)
			if serial ~= pairingSerial then
				return
			end
			local claim = api:request("POST", "/studio/pairings/claim", { deviceCode = deviceCode })
			if claim.ok and claim.body then
				local state = claim.body.status
				if state == "approved" then
					saveToken(claim.body.token)
					link = claim.body.link
					view = "home"
					pairingCode = nil
					render()
					task.spawn(reportPlace)
					return
				elseif state == "denied" or state == "expired" then
					view = "signedOut"
					pairingCode = nil
					setError(if state == "denied" then "The code was declined on the website." else "The code expired. Start again.")
					return
				end
			end
		end
		if serial == pairingSerial and view == "pairing" then
			view = "signedOut"
			pairingCode = nil
			setError("The code expired. Start again.")
		end
	end)
end

local function signOut()
	api:request("DELETE", "/studio/me")
	saveToken(nil)
	link = nil
	placeStatus = nil
	report = nil
	review = nil
	reviewSerial += 1
	answer = nil
	fixSignals = nil
	fix = nil
	fixSerial += 1
	view = "signedOut"
	render()
end

-- ───────────── Check scripts ─────────────

-- Polls the AI review of one check until it ends; a newer check stops the old poll.
local function watchReview(runId: string)
	reviewSerial += 1
	local serial = reviewSerial
	review = { status = "QUEUED" }
	render()
	for _ = 1, 72 do
		task.wait(5)
		if serial ~= reviewSerial then
			return
		end
		local response = api:request("GET", "/studio/audits/" .. runId .. "/ai-review")
		if serial ~= reviewSerial then
			return
		end
		if response.ok and response.body and response.body.review then
			review = response.body.review
			render()
			if review.status ~= "QUEUED" and review.status ~= "RUNNING" then
				return
			end
		elseif not response.ok and response.status ~= 0 then
			review = { status = "FAILED", errorMessage = response.message }
			render()
			return
		end
	end
	review = { status = "FAILED", errorMessage = "The AI review is taking long. See it on the dashboard later." }
	render()
end

local function runAudit()
	if busy then
		return
	end
	busy = true
	errorText = nil
	status = "Reading scripts…"
	render()
	local snapshot = Snapshot.collect()
	if snapshot.error or not snapshot.json then
		busy = false
		status = nil
		setError(snapshot.error)
		return
	end
	scriptsByPath = snapshot.byPath
	status = "Checking " .. snapshot.scriptCount .. " scripts…"
	review = nil
	reviewSerial += 1
	render()
	local wantsReview = aiReview and link ~= nil and link.canReview == true
	local path = if wantsReview then "/studio/audits?aiReview=1" else "/studio/audits"
	local response = api:request("POST", path, snapshot.json, true)
	busy = false
	status = nil
	if response.status == 401 then
		saveToken(nil)
		view = "signedOut"
		setError(response.message)
		return
	end
	if not response.ok then
		setError(response.message)
		return
	end
	report = response.body
	render()
	if wantsReview and report and report.run then
		task.spawn(watchReview, report.run.id)
	end
end

-- The same safety for the check: an error resets the panel instead of locking it.
do
	local check = runAudit
	runAudit = function()
		local ok, problem = pcall(check)
		if not ok then
			warn("[shipLua] check: " .. tostring(problem))
			busy = false
			status = nil
			setError("The check stopped with an error. Try again.")
		end
	end
end

local function openFinding(finding: any)
	local path = finding.scriptPath
	local target = if type(path) == "string" then scriptsByPath[path] or fixScripts[path] else nil
	if not target then
		setError("That script is not in the open place any more. Run the check again.")
		return
	end
	local line = if type(finding.line) == "number" then finding.line else 1
	-- A proposal carries the exact code it replaces: select all of it, not just the first line.
	local _, span = Highlight.lineOf(Changes.readSource(target), finding.find)
	task.spawn(Highlight.show, plugin, target, line, span)
end

-- ───────────── Ask ─────────────

local TASKS = {
	{ id = "UPDATE_PLAN", label = "Plan my next update" },
	{ id = "FEEDBACK_THEMES", label = "What are players saying?" },
	{ id = "MONETIZATION_REVIEW", label = "How can it earn more, fairly?" },
	{ id = "RETENTION_IDEAS", label = "How do I keep players coming back?" },
	{ id = "PLAYER_NOTES", label = "Write update notes for players" },
}

local askOnce: (taskId: string, question: string?) -> ()

-- An answer from the shipLua assistant. Whatever fails, the chat is never left stuck on
-- "Thinking…" (that left the input bar refusing every message).
local function ask(taskId: string, question: string?)
	if busy then
		return
	end
	local ok, problem = pcall(askOnce, taskId, question)
	if not ok then
		warn("[shipLua] ask: " .. tostring(problem))
		busy = false
		status = nil
		setError("The assistant could not answer this time. Try again.")
	end
end

askOnce = function(taskId: string, question: string?)
	busy = true
	errorText = nil
	answer = nil
	status = "Thinking… this can take a minute."
	render()
	local payload: { [string]: any } = { task = taskId }
	if question and question ~= "" then
		payload.question = question
	end
	local started = api:request("POST", "/studio/assistant/runs", payload)
	if not started.ok then
		busy = false
		status = nil
		setError(started.message)
		return
	end
	local runId = started.body.run.id
	local deadline = os.clock() + 300
	while os.clock() < deadline do
		task.wait(2)
		local polled = api:request("GET", "/studio/assistant/runs/" .. runId)
		if not polled.ok then
			busy = false
			status = nil
			setError(polled.message)
			return
		end
		local run = polled.body.run
		if run.status == "SUCCEEDED" and run.output then
			busy = false
			status = nil
			answer = run
			render()
			return
		elseif run.status == "SUCCEEDED" or run.status == "FAILED" or run.status == "CANCELLED" then
			busy = false
			status = nil
			setError(run.errorMessage or "The assistant could not answer this time. Try again.")
			return
		end
	end
	busy = false
	status = nil
	setError("The answer is taking longer than usual. It will appear on the website when it is ready.")
end


-- ───────────── Fix problems ─────────────

-- Counts plain (not pattern) matches of `needle`, stopping at two. Returns the first position.
local function findOnce(text: string, needle: string): (number, number?)
	local count, first, from = 0, nil, 1
	for _ = 1, 2 do
		local at = string.find(text, needle, from, true)
		if not at then
			break
		end
		count += 1
		first = first or at
		from = at + 1
	end
	return count, first
end

local function loadFixSignals()
	if fixLoading then
		return
	end
	fixLoading = true
	errorText = nil
	render()
	local response = api:request("GET", "/studio/fix-signals")
	fixLoading = false
	if not response.ok then
		-- An empty list stops the panel from asking again on every redraw; Refresh retries.
		fixSignals = {}
		setError(response.message)
		return
	end
	fixSignals = response.body.items or {}
	fixAvailable = response.body.available ~= false
	render()
end

-- Polls one run until it ends; asking again stops the old poll.
local function watchFix(fixId: string)
	fixSerial += 1
	local serial = fixSerial
	for _ = 1, 72 do
		task.wait(5)
		if serial ~= fixSerial then
			return
		end
		local response = api:request("GET", "/studio/fixes/" .. fixId)
		if serial ~= fixSerial then
			return
		end
		if response.ok and response.body and response.body.fix then
			fix = response.body.fix
			render()
			if fix.status ~= "QUEUED" and fix.status ~= "RUNNING" then
				return
			end
		elseif not response.ok and response.status ~= 0 then
			fix = { status = "FAILED", errorMessage = response.message, proposals = {} }
			render()
			return
		end
	end
	fix = { status = "FAILED", errorMessage = "The suggestions are taking long. Try again in a few minutes.", proposals = {} }
	render()
end

local function requestFix(signal: any)
	if busy then
		return
	end
	busy = true
	errorText = nil
	fix = nil
	-- Stops the poll of an earlier run from showing it again.
	fixSerial += 1
	fixConfirm = nil
	fixNotes = {}
	status = "Reading scripts…"
	render()
	local snapshot = Snapshot.collect()
	if snapshot.error or not snapshot.json then
		busy = false
		status = nil
		setError(snapshot.error)
		return
	end
	fixScripts = snapshot.byPath
	status = "Sending scripts related to this problem…"
	render()
	local query = "/studio/fixes?signalId=" .. HttpService:UrlEncode(signal.id)
	local response = api:request("POST", query, snapshot.json, true)
	busy = false
	status = nil
	if response.status == 401 then
		saveToken(nil)
		view = "signedOut"
		setError(response.message)
		return
	end
	if not response.ok then
		setError(response.message)
		return
	end
	fix = response.body.fix
	render()
	if fix.status == "QUEUED" or fix.status == "RUNNING" then
		task.spawn(watchFix, fix.id)
	end
end

local function reportDecision(proposal: any, decision: string)
	if not fix or not fix.id then
		return
	end
	local response = api:request("POST", "/studio/fixes/" .. fix.id .. "/proposals/" .. proposal.index .. "/decision", {
		decision = decision,
	})
	if response.ok and response.body and response.body.fix then
		fix = response.body.fix
		render()
	end
end

-- Applies one edit, only after the person pressed Apply and then confirmed. The text to replace
-- must still occur exactly once in the live script, so an edit never lands in the wrong place.
-- The change is one undo step (Ctrl+Z).
local function applyProposal(proposal: any): (boolean, string)
	local target = fixScripts[proposal.scriptPath]
	if not target or not target.Parent then
		return false, "That script is not in the open place any more. Ask for suggestions again."
	end
	local read, current = pcall(function()
		return ScriptEditorService:GetEditorSource(target)
	end)
	if not read or type(current) ~= "string" then
		current = (target :: any).Source
	end
	local count = findOnce(current, proposal.find)
	if count ~= 1 then
		return false,
			if count == 0
				then "The script changed since the suggestion, so the code to replace is not there any more. Nothing was changed."
				else "The code to replace appears more than once now. Nothing was changed; edit it by hand."
	end
	local before = (target :: any).Source
	local recording = ChangeHistoryService:TryBeginRecording("ShipLuaFix", "shipLua fix: " .. proposal.title)
	local done, problem = pcall(function()
		ScriptEditorService:UpdateSourceAsync(target, function(old: string): string?
			local matches, at = findOnce(old, proposal.find)
			if matches ~= 1 or not at then
				return nil
			end
			return string.sub(old, 1, at - 1) .. proposal.replace .. string.sub(old, at + #proposal.find)
		end)
	end)
	local after = (target :: any).Source
	local applied = done and type(after) == "string" and after ~= before
	if recording then
		ChangeHistoryService:FinishRecording(
			recording,
			if applied then Enum.FinishRecordingOperation.Commit else Enum.FinishRecordingOperation.Cancel
		)
	end
	if not applied then
		return false, "Studio did not take the edit" .. (if problem then " (" .. tostring(problem) .. ")" else "") .. ". Nothing was changed."
	end
	return true, "Applied. Press Ctrl+Z to undo, then test the place before you publish."
end

-- ───────────── Funnels, A/B tests and your AI tool ─────────────

-- Tells shipLua the place changed, so its dashboard refreshes for anyone looking at it.
local function reportActivity(kind: string, count: number)
	if link then
		api:request("POST", "/studio/activity", { kind = kind, count = count })
	end
end

local function currentApi()
	return api
end

local funnels = Funnels.new({
	api = currentApi,
	render = function()
		render()
	end,
	siteBase = Config.siteBase,
	report = reportActivity,
})

local SETTING_AGENTS_SEEN = "shiplua.agentsSeen"
local agentTeam = AgentTeam.new({
	api = currentApi,
	render = function()
		render()
	end,
	pageUrl = function()
		local dashboard = link and link.dashboardUrl
		local base = dashboard and string.match(dashboard, "^(.-/app/[^/]+)")
		return if base then base .. "/agents" else nil
	end,
	seen = function()
		local saved = plugin:GetSetting(SETTING_AGENTS_SEEN)
		return if type(saved) == "table" then saved else {}
	end,
	setSeen = function(seen)
		plugin:SetSetting(SETTING_AGENTS_SEEN, seen)
	end,
})

local tests = Tests.new({
	api = currentApi,
	render = function()
		render()
	end,
})

local agent: any = nil
local agentHandlers = funnels:handlers()
agentHandlers.list_instances = PlaceTools.listInstances
agentHandlers.get_properties = PlaceTools.getProperties
agentHandlers.read_source = PlaceTools.readSource
agentHandlers.find = PlaceTools.find
agentHandlers.logs = PlaceTools.logs
agentHandlers.playtest = PlaceTools.playtest
agentHandlers.lint = function()
	if not link then
		error("Sign the shipLua plugin in first: press Sign in in the shipLua panel.")
	end
	local snapshot = Snapshot.collect()
	if snapshot.error or not snapshot.json then
		error(snapshot.error or "The place could not be read.")
	end
	scriptsByPath = snapshot.byPath
	local response = api:request("POST", "/studio/audits", snapshot.json, true)
	if not response.ok then
		error(response.message)
	end
	report = response.body
	task.defer(render)
	local findings = {}
	for _, finding in response.body.findings or {} do
		table.insert(findings, {
			severity = finding.severity,
			title = finding.title,
			description = finding.description,
			fix = if finding.recommendation then finding.recommendation.summary else nil,
			scriptPath = finding.scriptPath,
			line = finding.line,
		})
	end
	return { scriptsChecked = snapshot.scriptCount, findings = findings }
end
agentHandlers.sdk_install = function(args)
	local files, problem = Sdk.fetch(Config.siteBase)
	if not files then
		error(problem)
	end
	return agent:submit({
		summary = "Add or update the shipLua SDK " .. files.version,
		changes = Sdk.changes(files),
		forceApproval = true,
		activity = "sdk_installed",
		waitMs = args.waitMs,
	})
end

local guide = Guide.new({
	api = currentApi,
	render = function()
		render()
	end,
	open = function(target: string)
		tab = "grow"
		growTab = if target == "tests" then "tests" else "funnels"
		errorText = nil
		if target == "sdk" then
			funnels:startSdk()
		end
		render()
	end,
})

agentHandlers.setup_guide = function()
	if not link then
		error("Sign the shipLua plugin in first: press Sign in in the shipLua panel. That is step 1, connecting the game.")
	end
	local data, problem = guide:fetch()
	if not data then
		error(problem)
	end
	return data
end
agentHandlers.diagnose_game = function(args)
	if not link then
		error("Sign the shipLua plugin in first: press Sign in in the shipLua panel.")
	end
	local payload: { [string]: any } = { question = string.sub(tostring(args.question or ""), 1, 500) }
	if type(args.focus) == "string" and args.focus ~= "" then
		payload.focus = args.focus
	end
	local response = api:request("POST", "/studio/diagnose", payload)
	if not response.ok then
		error(response.message)
	end
	return response.body
end
agentHandlers.search_knowledge = function(args)
	if not link then
		error("Sign the shipLua plugin in first: press Sign in in the shipLua panel.")
	end
	local payload: { [string]: any } = {}
	for _, field in { "query", "domain", "genre", "metric" } do
		if type(args[field]) == "string" and args[field] ~= "" then
			payload[field] = args[field]
		end
	end
	if type(args.limit) == "number" then
		payload.limit = math.clamp(math.floor(args.limit), 1, 15)
	end
	local response = api:request("POST", "/studio/knowledge", payload)
	if not response.ok then
		error(response.message)
	end
	return response.body
end
agentHandlers.draft_ab_test = function(args)
	local created, problem = tests:draft({
		name = tostring(args.name or ""),
		key = if type(args.key) == "string" then args.key else nil,
		control = tostring(args.control or ""),
		test = tostring(args.test or ""),
		metric = if type(args.metric) == "string" then args.metric else nil,
	})
	if not created then
		error(problem)
	end
	return { status = "draft", name = created.experiment.name, startItHere = created.dashboardUrl, codeToAdd = created.snippet }
end

agent = Agent.new({
	plugin = plugin,
	render = function()
		render()
	end,
	report = reportActivity,
	handlers = agentHandlers,
	-- A change is waiting: bring the panel up on the Agent tab.
	onWaiting = function()
		-- The change shows as a permission card at the end of the chat.
		if tab == "agent" then
			tab = if #assistant.messages > 0 then "assistant" else "home"
		end
		widget.Enabled = true
	end,
	info = function()
		return {
			version = Config.version,
			place = { name = string.sub(game.Name, 1, 100), placeId = math.max(game.PlaceId, 0), gameId = math.max(game.GameId, 0) },
			signedIn = link ~= nil,
			project = if link then link.project.name else nil,
		}
	end,
})

-- The built-in assistant (your own Claude key): the same tools as an outside AI tool, plus the
-- guided setup. Everything it changes goes through the approval queue above.
local function objectSchema(properties: { [string]: any }?, required: { string }?): { [string]: any }
	local schema: { [string]: any } = { type = "object" }
	if properties then
		schema.properties = properties
	end
	if required then
		schema.required = required
	end
	return schema
end

local function call(name: string)
	return function(input: { [string]: any })
		return agentHandlers[name](input)
	end
end

local assistantTools: { [string]: any } = {
	list_instances = {
		description = "Children of an instance (full name with dots, e.g. ServerScriptService); omit path for the services. depth 1-3.",
		schema = objectSchema({ path = { type = "string" }, depth = { type = "integer" } }),
		run = call("list_instances"),
	},
	get_properties = {
		description = "Common properties and attributes of one instance.",
		schema = objectSchema({ path = { type = "string" } }, { "path" }),
		run = call("get_properties"),
	},
	read_source = {
		description = "A script's source with line numbers, optionally a line range.",
		schema = objectSchema({ path = { type = "string" }, startLine = { type = "integer" }, endLine = { type = "integer" } }, { "path" }),
		run = call("read_source"),
	},
	find_in_place = {
		description = "Find text in script sources (in = source) or instance names (in = names).",
		schema = objectSchema({ query = { type = "string" }, ["in"] = { type = "string", enum = { "source", "names" } }, limit = { type = "integer" } }, { "query" }),
		run = call("find"),
	},
	get_output_log = {
		description = "Recent lines of the Studio Output window.",
		schema = objectSchema({ limit = { type = "integer" } }),
		run = call("logs"),
	},
	lint_place = {
		description = "shipLua's code review of the place's scripts; findings most serious first.",
		schema = objectSchema(),
		run = call("lint"),
	},
	propose_changes = {
		description = "Propose ALL changes of this reply as one batch. Ops: edit_script {path, find, replace} (find occurs once), set_source {path, source}, insert_after {path, anchor, text}, prepend {path, text}, create_script {parentPath, name, className, source}, create_instance {parentPath, name, className}, set_property {path, property, value}, delete_instance {path}. The person sees a diff and approves; returns the status.",
		schema = objectSchema({
			summary = { type = "string" },
			changes = { type = "array", items = { type = "object" } },
		}, { "summary", "changes" }),
		run = function(input)
			return agent:submit({ summary = input.summary, changes = input.changes, waitMs = 45000 })
		end,
	},
	diagnose_game = {
		description = "Start here for any why or is-it-working question about this game (players dropping or not coming back, a shop that does not sell, whether an update worked, who plays). Runs the analyses that answer it on the game this panel is signed in to (its numbers against their bars, odd days, the last update's before/after, similar public games for outside causes such as a bigger competitor, the audience mix) and returns readings with the arithmetic, likely causes and next steps (an A/B test sized for this game's traffic, a remote config change, a funnel, a code fix here in Studio, or questions for the team). Read-only. Follow its howToAnswer. Causes are guidance, not proof.",
		schema = objectSchema({ question = { type = "string" }, focus = { type = "string" } }, { "question" }),
		run = call("diagnose_game"),
	},
	search_knowledge = {
		description = "The Roblox knowledge base: what a professional Roblox game analyst knows, as short sourced entries (player psychology, onboarding, progression, retention, LiveOps, monetization, economy, discovery and the algorithm, why numbers move such as a competitor launch, genre trend, season, outage or a bad update, audience shifts, performance, A/B tests, Roblox rules, genre notes). Search by words; optional domain, genre or metric filters. Use it for why-did-players-drop, is-our-audience-shifting and what-should-we-try questions, then check this game before concluding. Entries are general guidance: cite their sources, treat verifyFirst items as possibly out of date, and suggest only ideas that fit this game.",
		schema = objectSchema({
			query = { type = "string" },
			domain = { type = "string" },
			genre = { type = "string" },
			metric = { type = "string" },
			limit = { type = "integer" },
		}),
		run = call("search_knowledge"),
	},
	setup_guide = {
		description = "The guided setup for this game: connect, plan, SDK, funnels, A/B test, each with a status and a sentence to say before acting.",
		schema = objectSchema(),
		run = call("setup_guide"),
	},
	install_sdk = {
		description = "Install or update the shipLua SDK in ServerScriptService. The person approves the change in the panel.",
		schema = objectSchema(),
		run = call("sdk_install"),
	},
	plan_funnel_setup = {
		description = "Read the place and propose the starter funnel steps, where each is counted, and warnings. Show the steps and ask which to keep.",
		schema = objectSchema(),
		run = function()
			local plan, problem = funnels:fetchPlan()
			if not plan then
				error(problem)
			end
			funnels.plan = plan
			funnels.choices = {}
			local steps = {}
			for _, step in plan.steps do
				funnels.choices[step.key] = { enabled = true, label = nil, placement = 1 }
				local where = step.placements[1]
				table.insert(steps, {
					key = step.key,
					label = step.label,
					alreadyTracked = step.alreadyTracked,
					where = if where then where.label .. (if where.scriptPath then " (" .. where.scriptPath .. ")" else "") else "no safe spot found: the person pastes one line",
				})
			end
			local warnings = {}
			for _, warning in plan.warnings do
				table.insert(warnings, warning.message)
			end
			return { steps = steps, sdk = plan.sdk.state, warnings = warnings, purchaseFix = plan.purchaseFix ~= nil }
		end,
	},
	apply_funnel_setup = {
		description = "After the person agreed: propose the tracking code for the kept steps (skip lists step keys to leave out) as one change they approve in the panel.",
		schema = objectSchema({ skip = { type = "array", items = { type = "string" } }, includePurchaseFix = { type = "boolean" } }),
		run = function(input)
			if not funnels.plan then
				error("Call plan_funnel_setup first.")
			end
			for _, key in (if type(input.skip) == "table" then input.skip else {}) do
				if funnels.choices[key] then
					funnels.choices[key].enabled = false
				end
			end
			funnels.includeFix = input.includePurchaseFix ~= false
			return agent:submit({
				summary = "Add funnel tracking",
				changes = funnels:selectedChanges(),
				forceApproval = true,
				activity = "funnel_code_applied",
				waitMs = 45000,
			})
		end,
	},
	save_funnel = {
		description = "Save the kept funnel steps on the shipLua dashboard (after the code is applied).",
		schema = objectSchema(),
		run = function()
			if not funnels.plan then
				error("Call plan_funnel_setup first.")
			end
			local saved, problem = funnels:save(funnels:keptSteps(), nil)
			if not saved then
				error(problem)
			end
			return saved
		end,
	},
	draft_ab_test = {
		description = "Draft an A/B test of one value (e.g. starting coins): name, control (today's value), test (value to try), optional metric d1_retention | playtime_per_user | payer_conversion | d7_retention. It stays a draft until the person starts it themselves, in the Grow tab or on the website.",
		schema = objectSchema({
			name = { type = "string" },
			control = { type = "string" },
			test = { type = "string" },
			metric = { type = "string" },
		}, { "name", "control", "test" }),
		run = call("draft_ab_test"),
	},
}

-- What the assistant knows at the start of a chat: the place, the shipLua link, the SDK, scripts.
local function gatherContext(): string
	local lines = {
		"Place: " .. game.Name .. " (placeId " .. game.PlaceId .. ", universeId " .. game.GameId .. (if game.PlaceId > 0 then ")" else ", not published)"),
		"shipLua: " .. (if link then "signed in, experience " .. link.project.name else "not signed in"),
	}
	local _, sdkVersion = Sdk.find()
	table.insert(lines, "shipLua SDK: " .. (sdkVersion or "not installed"))
	local snapshot = Snapshot.collect()
	local paths = {}
	for path in snapshot.byPath do
		table.insert(paths, path)
	end
	table.sort(paths)
	table.insert(lines, "Scripts (" .. #paths .. "):")
	for index, path in paths do
		if index > 150 then
			table.insert(lines, "… " .. (#paths - 150) .. " more; use find_in_place.")
			break
		end
		local item = snapshot.byPath[path]
		local _, newlines = string.gsub((item :: any).Source, "\n", "")
		table.insert(lines, "- " .. path .. " (" .. item.ClassName .. ", " .. (newlines + 1) .. " lines)")
	end
	return table.concat(lines, "\n")
end

local assistant = Assistant.new({
	plugin = plugin,
	render = function()
		render()
	end,
	tools = assistantTools,
	gather = gatherContext,
})

local tour = Tour.new(plugin, function()
	render()
end)
-- Install help (requirements and troubleshooting), opened from "Install help".
local helpOpen = false
local function openHelp()
	helpOpen = true
	render()
end

-- ───────────── Views ─────────────

local function header(parent: Instance)
	Ui.header(parent, "shipLua")
end

local function renderSignedOut()
	header(body)
	Ui.text(body, "Sign in to shipLua", { bold = true, size = 15 })
	Ui.text(body, "Check your scripts for bugs that lose data or money, set up funnels and A/B tests, and let your agents and AI tools work in this place with your approval.", { dim = true })
	-- The same sign-in as the shipLua CLI: a short code you confirm on the website.
	local steps = Ui.card(body)
	Ui.step(steps, "1. Press Sign in. You get a short code.")
	Ui.step(steps, "2. Open the link it shows and check it's you.")
	Ui.step(steps, "3. Come back here. The panel signs in on its own.")
	Ui.button(body, if busy then "Starting…" else "Sign in", function()
		if not busy then
			startPairing()
		end
	end, { primary = true })
	Ui.text(body, "No password goes through Studio, and shipLua never asks for your Roblox cookie.", { size = 12, dim = true })

	local advanced = Ui.list(body, 4)
	Ui.text(advanced, "Server", { size = 12, dim = true })
	local box = Ui.input(advanced, Config.apiBase)
	box.Text = server()
	box.FocusLost:Connect(function()
		local value = string.gsub(box.Text, "%s", "")
		if value == "" or value == Config.apiBase then
			plugin:SetSetting(SETTING_SERVER, "")
		else
			plugin:SetSetting(SETTING_SERVER, value)
		end
		api = Api.new(server(), function()
			return token
		end)
	end)

	-- Reading the place and approving changes from your AI tool works without signing in.
	agent:render(body, Config.siteBase)
	Ui.button(body, "Take the tour", function()
		tour:start()
	end)
	Ui.button(body, "Install help", openHelp)
end

local offlineCountdown: TextLabel? = nil

local function renderOffline()
	header(body)
	local card = Ui.card(body, Ui.C.warn)
	Ui.text(card, "Can't reach shipLua servers", { bold = true, color = Ui.C.warn })
	Ui.text(card, offline.message, { size = 12, dim = true })
	offlineCountdown = Ui.text(card, "", { size = 12, dim = true })
	Ui.text(card, if link then "You're still signed in. Nothing you do here is sent until shipLua is back." else "You're still signed in.", { size = 12, dim = true })
	Ui.button(body, "Retry now", function()
		offline.retryAt = 0
	end, { primary = true })
end

local function renderPairing()
	header(body)
	Ui.text(body, "Open this page in your browser:", { dim = true })
	Ui.copyable(body, pairingUrl or "", true)
	Ui.text(body, "and enter this code:", { dim = true })
	local code = Ui.text(body, pairingCode or "", { size = 28, bold = true, mono = true, color = Ui.C.accent })
	code.TextXAlignment = Enum.TextXAlignment.Center
	Ui.text(body, "Waiting for you to approve it… This panel updates on its own.", { size = 12, dim = true })
	Ui.button(body, "Cancel", function()
		pairingSerial += 1
		pairingCode = nil
		view = "signedOut"
		render()
	end)
end

local function renderReport(parent: Instance)
	local run = report.run
	local findings = report.findings or {}
	local scanned = if run.source then run.source.scriptCount else 0
	-- As in the mockup: tool lines for what was read, then one card with the problems.
	Ui.step(parent, "Read " .. scanned .. (if scanned == 1 then " script" else " scripts"))
	Ui.step(parent, run.findingsOpened .. " new · " .. run.findingsResolved .. " fixed since last check")
	local summary = Ui.card(parent)
	if #findings == 0 then
		Ui.text(summary, "No problems found", { medium = true, color = Ui.C.ok })
	else
		Ui.text(summary, #findings .. (if #findings == 1 then " problem to fix" else " problems to fix"), { medium = true })
		for index, finding in findings do
			if index > 6 then
				Ui.text(summary, "and " .. (#findings - 6) .. " more below", { size = 12, dim = true })
				break
			end
			local line = Ui.row(summary)
			Ui.badge(line, finding.severity, Ui.SEVERITY_COLORS[finding.severity])
			local title = Ui.text(line, finding.title, { size = 12 })
			title.Size = UDim2.new(1, -80, 0, 0)
		end
	end
	Ui.text(parent, "Read-only: nothing in the place was changed", { size = 12, dim = true })

	if #findings > 0 then
		Ui.section(parent, "What to fix", "Most serious first. Open a script to jump to the line.")
	end
	for _, finding in findings do
		local card = Ui.card(parent, Ui.SEVERITY_COLORS[finding.severity])
		Ui.badge(card, finding.severity, Ui.SEVERITY_COLORS[finding.severity])
		Ui.text(card, finding.title, { bold = true })
		Ui.text(card, finding.description, { size = 13 })
		if finding.recommendation and finding.recommendation.summary then
			Ui.text(card, "Fix: " .. finding.recommendation.summary, { size = 13, dim = true })
		end
		if finding.scriptPath then
			local where = finding.scriptPath .. (if finding.line then ":" .. finding.line else "")
			Ui.button(card, "Open " .. where, function()
				openFinding(finding)
			end)
		end
	end

	if review then
		Ui.section(parent, "AI review")
		local head = Ui.card(parent, Ui.C.brand)
		if review.status == "QUEUED" or review.status == "RUNNING" then
			Ui.progress(head, "Reading the riskiest scripts. This usually takes a minute or two.")
		elseif review.status == "FAILED" then
			Ui.notice(parent, "error", review.errorMessage or "The AI review failed.")
		else
			if review.summary then
				Ui.text(head, review.summary, { size = 13 })
			end
			if review.isMock then
				Ui.text(head, "Demo review: no AI provider is connected on the server.", { size = 12, dim = true })
			end
			Ui.text(head, "Suggestions to check, not proof.", { size = 12, dim = true })
			for _, item in review.findings or {} do
				local severity = string.upper(item.severity)
				local card = Ui.card(parent, Ui.SEVERITY_COLORS[severity])
				local tags = Ui.row(card)
				Ui.badge(tags, severity, Ui.SEVERITY_COLORS[severity])
				if item.confidence == "low" then
					Ui.badge(tags, "Unsure")
				end
				Ui.text(card, item.title, { bold = true })
				Ui.text(card, item.explanation, { size = 13 })
				Ui.text(card, "Fix: " .. item.fix, { size = 13, dim = true })
				Ui.button(card, "Open " .. item.scriptPath .. ":" .. item.line, function()
					openFinding(item)
				end)
			end
		end
	end
end

local function renderAnswer(parent: Instance)
	local output = answer.output
	local top = Ui.card(parent, Ui.C.brand)
	Ui.text(top, output.headline, { bold = true, size = 15 })
	Ui.markdown(top, output.summary)
	if answer.isMock then
		Ui.text(top, "Demo answer: no AI provider is connected on the server.", { size = 12, dim = true })
	end
	for _, section in output.sections do
		Ui.section(parent, section.heading)
		for index, item in section.items do
			local card = Ui.card(parent)
			Ui.text(card, index .. ". " .. item.title, { bold = true, size = 14 })
			Ui.markdown(card, item.detail)
			Ui.richText(card, "Why: " .. item.why, { size = 12, dim = true })
		end
	end
	if output.playerMessage then
		Ui.section(parent, "Message for players", "Copy it into your game’s announcement or group post.")
		local box = Ui.copyable(parent, output.playerMessage)
		box.MultiLine = true
		box.TextWrapped = true
		box.AutomaticSize = Enum.AutomaticSize.Y
	end
	if #output.dataGaps > 0 then
		Ui.notice(parent, "info", "Would answer better with: " .. table.concat(output.dataGaps, " "))
	end
	Ui.text(parent, "Suggestions only. Nothing in your game was changed.", { size = 11, dim = true })
end


local function codeBox(parent: Instance, text: string)
	local box = Ui.copyable(parent, text, true)
	box.MultiLine = true
	box.TextWrapped = true
	box.TextSize = 12
	box.AutomaticSize = Enum.AutomaticSize.Y
end

-- A suggested fix as Claudio's permission card: the tool line, the edit as a diff, then Allow
-- (one undo step) or Deny.
local function renderProposal(parent: Instance, proposal: any)
	local severity = if proposal.confidence == "high" then "HIGH" elseif proposal.confidence == "medium" then "MEDIUM" else "LOW"
	Ui.step(parent, "Edit " .. proposal.scriptPath .. ":" .. proposal.line)
	local note = fixNotes[proposal.index]
	local function diffLines(card: Instance)
		local lines = {}
		for text in string.gmatch(proposal.find .. "\n", "(.-)\n") do
			table.insert(lines, { kind = "-", text = text })
		end
		for text in string.gmatch(proposal.replace .. "\n", "(.-)\n") do
			table.insert(lines, { kind = "+", text = text })
		end
		Ui.diff(card, lines)
	end
	if proposal.decision == "applied" or proposal.decision == "dismissed" then
		local card = Ui.card(parent)
		local head = Ui.row(card)
		Ui.badge(head, if proposal.decision == "applied" then "Applied" else "Denied", if proposal.decision == "applied" then Ui.C.ok else nil)
		local title = Ui.text(head, proposal.title, { medium = true })
		title.Size = UDim2.new(1, -90, 0, 0)
		if note then
			Ui.text(card, note, { size = 12, dim = true })
		end
		return
	end
	local card = Ui.permission(parent, {
		title = proposal.title,
		allowLabel = "Allow",
		onAllow = function()
			local applied, message = applyProposal(proposal)
			fixNotes[proposal.index] = message
			render()
			if applied then
				task.spawn(reportDecision, proposal, "applied")
			end
		end,
		onDeny = function()
			task.spawn(reportDecision, proposal, "dismissed")
		end,
	})
	local tags = Ui.row(card)
	Ui.badge(tags, proposal.confidence .. " confidence", Ui.SEVERITY_COLORS[severity])
	Ui.text(card, proposal.why, { size = 12, dim = true })
	diffLines(card)
	if note then
		Ui.notice(card, "warning", note)
	end
	Ui.button(card, "Show line", function()
		openFinding(proposal)
	end, { small = true })
end

local function renderFixes(current: Link)
	Ui.text(body, "Pick a crash or metric drop shipLua measured. The AI reads the scripts most related to it and suggests edits. Nothing changes until you press Apply and confirm.", { size = 12, dim = true })
	if not current.canReview then
		Ui.text(body, "Your role cannot send scripts to the AI. Ask an owner, admin or developer.", { dim = true })
		return
	end
	if fixSignals == nil then
		if fixLoading then
			Ui.progress(body, "Loading problems…")
		end
		if not fixLoading then
			-- Deferred: loading redraws the panel, which must not happen in the middle of a draw.
			task.defer(loadFixSignals)
		end
		return
	end
	if not fixAvailable then
		Ui.text(body, "AI fix suggestions are not set up on this shipLua server.", { dim = true })
		return
	end
	if #fixSignals == 0 then
		Ui.empty(body, "Nothing to fix right now", "No crash or metric drop. Connect Roblox analytics on the website to measure them, or check back after your next release.")
	end
	for _, signal in fixSignals do
		local severity = string.upper(signal.severity)
		local card = Ui.card(body, Ui.SEVERITY_COLORS[severity])
		Ui.badge(card, severity, Ui.SEVERITY_COLORS[severity])
		Ui.text(card, signal.title, { bold = true })
		Ui.text(card, signal.detail, { size = 13 })
		if signal.isMock then
			Ui.text(card, "Demo data: this experience uses the demo Roblox connection.", { size = 12, dim = true })
		end
		Ui.button(card, if busy then "Working…" else "Suggest a fix", function()
			task.spawn(requestFix, signal)
		end, { primary = true })
	end
	Ui.button(body, "Refresh problems", function()
		fixSignals = nil
		render()
	end)
	Ui.text(body, "Suggest a fix sends the scripts most related to that problem to Claude with secrets masked. They are kept encrypted until the run ends, then erased.", { size = 11, dim = true })
	if status then
		if busy then
			Ui.progress(body, status)
		else
			Ui.text(body, status, { dim = true })
		end
	end
	if not fix then
		return
	end
	Ui.section(body, "Suggested fixes", if fix.signal then "For: " .. fix.signal.title else nil)
	if fix.status == "QUEUED" or fix.status == "RUNNING" then
		Ui.progress(body, "Reading the related scripts. This usually takes a minute or two.")
		return
	elseif fix.status == "FAILED" then
		Ui.notice(body, "error", fix.errorMessage or "The suggestions failed.")
		return
	end
	local head = Ui.card(body, Ui.C.brand)
	if fix.summary then
		Ui.text(head, fix.summary, { size = 13 })
	end
	if fix.isMock then
		Ui.text(head, "Demo suggestions: no AI provider is connected on the server.", { size = 12, dim = true })
	end
	Ui.text(head, "Suggestions to check, not proof the edit fixes the problem.", { size = 12, dim = true })
	if #fix.proposals == 0 then
		Ui.empty(body, "No edit to suggest", "The AI found nothing it could safely change in these scripts.")
	end
	for _, proposal in fix.proposals do
		renderProposal(body, proposal)
	end
end

local function openFunnels()
	tab = "grow"
	growTab = "funnels"
	errorText = nil
	render()
end

-- What each command and starter chip opens. "home" is the welcome message only.
local SECTIONS: { [string]: string } = {
	home = "",
	check = "Check this place",
	fix = "Fix problems",
	grow = "Set up funnels",
	tests = "Draft an A/B test",
	ask = "Ask about my game",
	assistant = "",
	agent = "Agents and AI tools",
	settings = "Settings",
	help = "Commands",
}

local COMMANDS = {
	{ name = "/check", tab = "check", detail = "Check this place for bugs that lose data or money" },
	{ name = "/fix", tab = "fix", detail = "Fix a crash or metric drop shipLua measured" },
	{ name = "/funnels", tab = "grow", detail = "Set up funnels" },
	{ name = "/abtest", tab = "tests", detail = "Draft an A/B test" },
	{ name = "/ask", tab = "ask", detail = "Plan an update, read feedback, earn more" },
	{ name = "/agents", tab = "agent", detail = "Your AI tools and changes waiting for you" },
	{ name = "/settings", tab = "settings", detail = "Your key, AI review, sign out" },
	{ name = "/help", tab = "help", detail = "This list" },
}

local function open(section: string)
	if section == "tests" then
		tab = "grow"
		growTab = "tests"
	elseif section == "grow" then
		tab = "grow"
		growTab = "funnels"
	else
		tab = section
	end
	errorText = nil
	render()
end

-- What the person typed in the input bar: a /command, or a question for the assistant.
local function submit(raw: string)
	local text = string.gsub(raw, "^%s+", "")
	text = string.gsub(text, "%s+$", "")
	if text == "" then
		return
	end
	if string.sub(text, 1, 1) ~= "/" and (if assistant.key ~= "" then assistant.busy else busy) then
		-- Still answering the last message: keep what they typed so they can send it after.
		setError("Still working on your last message. Send this one when it finishes.")
		return
	end
	inputBox.Text = ""
	errorText = nil
	if string.sub(text, 1, 1) == "/" then
		local name = string.lower(string.match(text, "^(/%S+)") or text)
		for _, command in COMMANDS do
			if command.name == name then
				open(command.tab)
				return
			end
		end
		open("help")
		return
	end
	local current = link
	if not current then
		return
	end
	if assistant.key ~= "" then
		tab = "assistant"
		render()
		task.spawn(function()
			assistant:send(text)
		end)
	elseif string.find(string.lower(text), "funnel", 1, true) then
		-- Funnels are set up here, not described: open the setup flow.
		openFunnels()
	elseif current.canAsk and #text >= 3 then
		tab = "ask"
		lastQuestion = text
		render()
		task.spawn(ask, "QUESTION", text)
	else
		errorText = "Your role cannot ask the assistant. Ask an owner or admin."
		render()
	end
end

-- Typing "/" opens the matching commands above the input bar, as in Claudio and the CLI.
inputBox:GetPropertyChangedSignal("Text"):Connect(function()
	local text = inputBox.Text
	if string.sub(text, 1, 1) ~= "/" or string.find(text, "%s") then
		if popup.Visible then
			hidePopup()
		end
		return
	end
	local typed = string.lower(text)
	local items: { PopupItem } = {}
	for _, command in COMMANDS do
		if string.sub(command.name, 1, #typed) == typed then
			table.insert(items, {
				label = command.name,
				detail = plainText(command.detail),
				pick = function()
					inputBox.Text = ""
					open(command.tab)
				end,
			})
		end
	end
	showPopup(items)
end)

inputBox.FocusLost:Connect(function(enterPressed)
	if enterPressed then
		hidePopup()
		submit(inputBox.Text)
	end
end)
sendButton.Activated:Connect(function()
	submit(inputBox.Text)
end)

-- "claude-sonnet-5-5" → "Sonnet 5.5", as in the CLI.
local function modelLabel(id: string): string
	local family, major, minor = string.match(id, "^claude%-(%a+)%-(%d+)%-?(%d*)")
	if not family then
		return id
	end
	return string.upper(string.sub(family, 1, 1)) .. string.sub(family, 2) .. " " .. major .. (if minor ~= "" then "." .. minor else "")
end

-- The approval mode, in the words of the mockup.
local MODE_WORDS: { [string]: string } = {
	manual = "Ask before edits",
	accept_edits = "Accept edits",
	plan = "Plan only",
	auto = "Auto",
}

local function showModels()
	local items: { PopupItem } = {}
	for _, model in Assistant.MODELS do
		table.insert(items, {
			label = modelLabel(model.id),
			detail = plainText(model.detail),
			current = model.id == assistant.model,
			pick = function()
				assistant:save(assistant.key, model.id, assistant.effort)
			end,
		})
	end
	showPopup(items, "Model")
end

local function showModes()
	local items: { PopupItem } = {}
	for _, mode in Agent.MODES do
		table.insert(items, {
			label = MODE_WORDS[mode.id] or mode.label,
			detail = plainText(mode.detail),
			current = mode.id == agent.mode,
			pick = function()
				agent:setMode(mode.id)
			end,
		})
	end
	showPopup(items, "When your AI tool changes something")
end

local function showCommands()
	local items: { PopupItem } = {}
	for _, command in COMMANDS do
		table.insert(items, {
			label = command.name,
			detail = plainText(command.detail),
			pick = function()
				inputBox.Text = ""
				open(command.tab)
			end,
		})
	end
	showPopup(items, "Commands")
end

-- Whether the open place needs a word in the context line.
local function renderPlaceLine(current: Link)
	local status = if type(placeStatus) == "table" then placeStatus.status else nil
	local canAdd = current.role == "OWNER" or current.role == "ADMIN"
	local words = nil
	if status == "proposed" then
		words = if canAdd then "Not in shipLua yet · Add ›" else "Not in shipLua yet · Ask an owner ›"
	elseif status == "other_experience" then
		words = "Another game ›"
	elseif status == "unpublished" then
		words = "Not published ›"
	end
	placeAction.Visible = words ~= nil
	placeAction.Text = words or ""
	if not words then
		placeOpen = false
	end
end

placeAction.Activated:Connect(function()
	placeOpen = not placeOpen
	render()
end)

-- Under the input box (Claudio's Tools row): +, the approval mode, then the model and the usage
-- ring on the right. The model and ring show with your own key; on shipLua's AI the server picks.
local function renderTools()
	Ui.clear(toolsRow)
	local add = Ui.iconButton(toolsRow, Ui.ICONS.Add, function()
		if popup.Visible then
			hidePopup()
		else
			showCommands()
		end
	end)
	add.LayoutOrder = 1
	local mode = Ui.pill(toolsRow, MODE_WORDS[agent.mode] or agent.mode, function()
		if popup.Visible then
			hidePopup()
		else
			showModes()
		end
	end, true)
	mode.LayoutOrder = 2
	local spacer = Instance.new("Frame")
	spacer.BackgroundTransparency = 1
	spacer.Size = UDim2.new()
	spacer.LayoutOrder = 3
	spacer.Parent = toolsRow
	Ui.fill(spacer)
	if assistant.key ~= "" then
		local model = Ui.pill(toolsRow, modelLabel(assistant.model), function()
			if popup.Visible then
				hidePopup()
			else
				showModels()
			end
		end)
		model.LayoutOrder = 4
		local share = math.clamp(assistant.usage.context / assistant:window(), 0, 1)
		local ring = Ui.usageRing(toolsRow, share)
		ring.LayoutOrder = 5
		ring.Activated:Connect(function()
			setError("This chat uses " .. math.floor(share * 100 + 0.5) .. "% of " .. modelLabel(assistant.model) .. "'s context. Press New to start fresh.")
		end)
	else
		local label = Ui.text(toolsRow, "shipLua AI", { size = 12, dim = true })
		label.AutomaticSize = Enum.AutomaticSize.XY
		label.Size = UDim2.new()
		label.TextWrapped = false
		label.LayoutOrder = 4
	end
end

-- The chat's title, as in Claudio: its first message.
local function chatTitle(): string
	for _, entry in assistant.entries do
		if entry.kind == "user" then
			return entry.text
		end
	end
	return "Chat"
end

-- Claudio's StatusBar: Agents (Back while a page is open), the chat's title, settings, New.
local function renderTopBar(current: Link)
	Ui.clear(topBar)
	local paged = tab == "agent" or tab == "settings"
	local agents = Ui.button(topBar, if paged then "Back" else "Agents", function()
		open(if paged then (if #assistant.messages > 0 then "assistant" else "home") else "agent")
	end)
	agents.LayoutOrder = 1
	-- Something waits for you (a change to approve, or new lines from an Agent): a small dot.
	local waiting = agent:waiting() + agentTeam:unreadCount()
	if waiting > 0 and not paged then
		local dot = Instance.new("Frame")
		dot.AnchorPoint = Vector2.new(0.5, 0.5)
		dot.Position = UDim2.new(1, 7, 0, -2)
		dot.Size = UDim2.fromOffset(7, 7)
		dot.BackgroundColor3 = Ui.C.brand
		dot.BorderSizePixel = 0
		dot.ZIndex = 3
		Ui.corner(dot, 4)
		dot.Parent = agents
	end
	local title = Instance.new("TextLabel")
	title.Name = "Title"
	title.BackgroundTransparency = 1
	title.Size = UDim2.fromScale(0, 0)
	title.AutomaticSize = Enum.AutomaticSize.Y
	title.TextXAlignment = Enum.TextXAlignment.Left
	title.TextTruncate = Enum.TextTruncate.AtEnd
	title.TextSize = Ui.TEXT
	title.FontFace = Ui.MEDIUM
	title.TextColor3 = Ui.C.fg
	title.Text = if tab == "agent" then "Agents"
		elseif SECTIONS[tab] and SECTIONS[tab] ~= "" then SECTIONS[tab]
		elseif tab == "assistant" then chatTitle()
		else "New chat"
	title.LayoutOrder = 2
	title.Parent = topBar
	Ui.fill(title)
	local gear = Ui.iconButton(topBar, Ui.ICONS.Settings, function()
		open(if tab == "settings" then "home" else "settings")
	end, { active = tab == "settings" })
	gear.LayoutOrder = 3
	local newButton = Ui.button(topBar, "New", function()
		if not assistant.busy then
			assistant:reset()
		end
		agent.allowChat = false
		answer = nil
		lastQuestion = nil
		open("home")
	end, { primary = true })
	newButton.LayoutOrder = 4
	contextLine.Text = "Game · " .. current.project.name
	renderPlaceLine(current)
	renderTools()
end

local SUGGESTED_QUESTIONS = {
	"Playtest my game and tell me what feels wrong",
	"Why do players leave in the first few minutes?",
	"What should I fix first?",
	"Plan my next update",
	"How can I earn more without being pushy?",
}

-- How to playtest with shipLua, shown whenever someone asks for one: the AI cannot press Play
-- itself, but the person can, and the CLI can run a timed playtest for them.
local function playtestTip(parent: Instance)
	local card = Ui.card(parent)
	Ui.text(card, "How to playtest with shipLua", { bold = true })
	Ui.richText(card, "• **Yourself:** press Play (F5), try the part that feels wrong, stop, then tell me what happened or paste the red lines from Output.\n• **With the CLI:** in a terminal, run `shiplua chat` and type `/playtest`. It runs a timed playtest through Studio and reads the Output log for you.", { size = 13 })
	Ui.button(card, "Install the CLI", openHelp, { width = 120 })
end

local function asksForPlaytest(text: string?): boolean
	local lower = string.lower(text or "")
	return string.find(lower, "playtest", 1, true) ~= nil or string.find(lower, "play test", 1, true) ~= nil or string.find(lower, "test my game", 1, true) ~= nil
end

-- The first message of a new chat (the mockup's greeting), with the starters under it.
local function welcome(current: Link)
	local reply = Ui.list(body, 8)
	Ui.text(reply, "Hi " .. current.user.displayName .. ". I can check this place, fix what I find, and set up funnels and A/B tests. What should we do?")
	local chips = Ui.chips(reply)
	for _, item in { { "Check this place", "check" }, { "Fix problems", "fix" }, { "Set up funnels", "grow" }, { "Draft an A/B test", "tests" }, { "Ask about my game", "ask" } } do
		Ui.chip(chips, item[1], function()
			open(item[2])
		end)
	end
	-- Questions people often start with: one click sends it.
	if current.canAsk or assistant.key ~= "" then
		Ui.text(reply, "Or ask:", { size = 12, dim = true })
		local questions = Ui.list(reply, 4)
		for _, question in SUGGESTED_QUESTIONS do
			local line = Ui.chip(questions, question, function()
				submit(question)
			end)
			line.BackgroundTransparency = 1
		end
	end
end

local function renderCheck(current: Link)
	if not current.canAudit then
		Ui.text(body, "Your role can view results but not run checks. Ask an owner or admin.", { dim = true })
		return
	end
	if not report and not busy then
		Ui.text(body, "I read the scripts and remotes in the open place. Nothing is changed, and the source is not kept after the check.", { size = 13 })
		Ui.button(body, "Check this place", runAudit, { primary = true, width = 140 })
	end
	if status then
		if busy then
			Ui.progress(body, status)
		else
			Ui.step(body, status)
		end
	end
	if report then
		renderReport(body)
		Ui.button(body, "Check again", runAudit, { width = 110 })
	end
end

local function renderAsk(current: Link)
	if not current.canAsk then
		Ui.text(body, "Your role cannot ask the assistant. Ask an owner or admin.", { dim = true })
		return
	end
	if not answer and not busy then
		Ui.text(body, "Ask anything below, or pick one:", { size = 13 })
		local chips = Ui.chips(body)
		for _, item in TASKS do
			Ui.chip(chips, item.label, function()
				lastQuestion = item.label
				task.spawn(ask, item.id)
			end)
		end
	end
	if status then
		if busy then
			Ui.progress(body, status)
		else
			Ui.step(body, status)
		end
	end
	if asksForPlaytest(lastQuestion) then
		playtestTip(body)
	end
	if answer then
		renderAnswer(body)
	end
	Ui.text(body, "For a full update plan with the best time to ship, open Update plans for this game on the shipLua website.", { size = 11, dim = true })
end

local function renderSettings(current: Link)
	assistant:renderSettings(body)
	-- Your own AI tool (Claude Code, Codex, Cursor) through the shipLua CLI, and its history.
	agent:render(body, Config.siteBase)
	if current.canReview then
		local card = Ui.card(body)
		Ui.text(card, "AI review of scripts", { bold = true })
		Ui.text(card, "When on, a check also sends the riskiest server scripts to Claude with secrets masked, kept encrypted until the review ends, then erased.", { size = 12, dim = true })
		Ui.button(card, if aiReview then "AI review: on" else "AI review: off", function()
			aiReview = not aiReview
			plugin:SetSetting(SETTING_AI_REVIEW, aiReview)
			render()
		end, { primary = aiReview, width = 120 })
	end
	local card = Ui.card(body)
	Ui.text(card, "Full history, team and settings", { bold = true })
	Ui.copyable(card, current.dashboardUrl)
	local actions = Ui.row(card)
	Ui.button(actions, "Take the tour", function()
		tour:start()
	end, { width = 110 })
	Ui.button(actions, "Install help", openHelp, { width = 110 })
	Ui.button(actions, "Sign out of this Studio", signOut, { width = 170, danger = true })
end

local function renderHelp()
	Ui.text(body, "Type one of these in the box below:", { size = 13 })
	local card = Ui.card(body)
	for _, command in COMMANDS do
		local row = Ui.row(card)
		local name = Ui.text(row, command.name, { mono = true, size = 12, color = Ui.C.accent })
		name.Size = UDim2.new(0, 80, 0, 0)
		local detail = Ui.text(row, command.detail, { size = 12 })
		detail.Size = UDim2.new(1, -90, 0, 0)
	end
	-- What the shipLua CLI needs, and fixes for what usually goes wrong.
	Ui.button(body, "Install help", openHelp)
end

local renderSection: (current: Link) -> ()

local function renderHome()
	local current = link :: Link
	renderTopBar(current)
	renderPlaceStatus()
	renderSection(current)
	-- Changes from your AI tool wait at the end of the chat, as Claudio's permission card.
	if tab ~= "agent" and tab ~= "settings" then
		agent:renderWaiting(body)
	end
end

renderSection = function(current: Link)
	if tab == "home" then
		welcome(current)
		return
	end
	-- The command or chip that opened this section, shown as the person's own message.
	local said = if tab == "ask" and lastQuestion then lastQuestion elseif tab == "grow" and growTab == "tests" then SECTIONS.tests else SECTIONS[tab]
	if said and said ~= "" and tab ~= "settings" and tab ~= "agent" and tab ~= "help" then
		Ui.bubble(body, "user", said)
	end
	if tab == "check" then
		renderCheck(current)
	elseif tab == "fix" then
		renderFixes(current)
	elseif tab == "grow" then
		-- After the SDK or funnel code changes, the setup card reads the place again.
		if guide.revision ~= funnels.revision then
			guide.revision = funnels.revision
			guide.data = nil
		end
		guide:render(body)
		if growTab == "tests" then
			tests:render(body)
		else
			funnels:render(body)
		end
	elseif tab == "agent" then
		agentTeam:render(body)
	elseif tab == "assistant" then
		assistant:render(body, true)
		if asksForPlaytest(chatTitle()) and not assistant.busy then
			playtestTip(body)
		end
	elseif tab == "settings" then
		renderSettings(current)
	elseif tab == "help" then
		renderHelp()
	else
		renderAsk(current)
	end
end

local function draw()
	Ui.clear(body)
	layoutChrome(view == "home" and link ~= nil and not tour.open)
	if update then
		renderUpdate()
	end
	if tour.open then
		header(body)
		tour:draw(body)
		return
	end
	if helpOpen then
		header(body)
		Help.draw(body, Config.siteBase, function()
			helpOpen = false
			render()
		end)
		return
	end
	if errorText then
		Ui.notice(body, "error", errorText)
	end
	if view == "loading" then
		header(body)
		Ui.progress(body, "Connecting to shipLua servers…")
	elseif view == "offline" then
		renderOffline()
	elseif view == "signedOut" then
		renderSignedOut()
	elseif view == "pairing" then
		renderPairing()
	elseif link then
		renderHome()
	end
end

-- A mistake while drawing shows on the panel with the reason, instead of leaving it blank.
-- Keeps the newest message of a chat in view: if you were reading the end, the view follows new
-- lines; scrolled up, it stays where you are. Opening any other page starts at its top.
local drawnTab: string? = nil
local function follow(toEnd: boolean)
	local function place()
		local bottom = math.max(0, body.AbsoluteCanvasSize.Y - body.AbsoluteWindowSize.Y)
		body.CanvasPosition = Vector2.new(0, if toEnd then bottom else 0)
	end
	task.defer(place)
	task.delay(0.08, place)
end

render = function()
	local atEnd = body.CanvasPosition.Y + body.AbsoluteWindowSize.Y >= body.AbsoluteCanvasSize.Y - 48
	local moved = tab ~= drawnTab
	drawnTab = tab
	local ok, problem = xpcall(draw, debug.traceback)
	if moved then
		follow(tab == "assistant")
	elseif atEnd and tab == "assistant" then
		follow(true)
	end
	if ok then
		return
	end
	warn("[shipLua] The panel could not draw: " .. tostring(problem))
	pcall(function()
		Ui.clear(body)
		Ui.notice(body, "error", "Something in the shipLua panel broke. Try again, or send the text below to support@shiplua.com.")
		codeBox(body, tostring(problem))
		Ui.button(body, "Try again", function()
			render()
		end)
	end)
end

render()
-- Light or dark: follow the Studio theme, like Studio's own panels.
local themeConnection = Ui.onThemeChanged(function()
	paintChrome()
	render()
end)
local unloading = false
plugin.Unloading:Connect(function()
	unloading = true
	if themeConnection then
		themeConnection:Disconnect()
	end
end)
task.spawn(checkSignedIn)
-- Keeping up with the dashboard. A plugin cannot be sent a message, so it keeps one request
-- open (GET /studio/live) that the server answers the moment something changes, such as an
-- Agent edited or removed on the website, then asks again. A check every 15 s backs it up
-- (another server instance, a lost answer), and clicking into the panel reads at once.
local SYNC_SECONDS = 15
local lastSync = 0

local function sync()
	if unloading or not link or view ~= "home" then
		return
	end
	lastSync = os.clock()
	checkSignedIn()
	if view == "home" then
		agentTeam:load()
	end
end

task.spawn(function()
	while not unloading do
		task.wait(1)
		if view == "offline" then
			local left = math.max(0, math.ceil(offline.retryAt - os.clock()))
			if offlineCountdown and offlineCountdown.Parent then
				offlineCountdown.Text = if left > 0 then "Trying again in " .. left .. "s…" else "Trying again…"
			end
			if left == 0 then
				checkSignedIn()
			end
		elseif widget.Enabled and os.clock() - lastSync >= SYNC_SECONDS then
			sync()
		end
	end
end)

task.spawn(function()
	while not unloading do
		if not link or view ~= "home" or not widget.Enabled then
			task.wait(2)
			continue
		end
		local response = api:request("GET", "/studio/live")
		if unloading then
			break
		end
		if response.ok then
			for _, event in (response.body and response.body.events) or {} do
				if event.kind == "agents" then
					agentTeam:load()
				end
			end
		elseif response.status == 401 or unreachable(response) then
			-- checkSignedIn decides between signed out and offline.
			sync()
			task.wait(5)
		else
			task.wait(SYNC_SECONDS)
		end
	end
end)

local lastFocus = 0
widget.WindowFocused:Connect(function()
	if os.clock() - lastFocus > 3 then
		lastFocus = os.clock()
		task.spawn(sync)
	end
end)
task.spawn(function()
	while true do
		checkForUpdate()
		task.wait(UPDATE_CHECK_SECONDS)
	end
end)
