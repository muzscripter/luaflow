-- shipLua for Roblox Studio: check the open place's scripts, ask the assistant, review AI fix
-- suggestions, set up funnels and A/B tests, and let your own AI tool work in the place with
-- your approval, from a panel inside Studio. Sign-in uses a short code you approve on the
-- shipLua website, so the plugin never sees your password and never asks for your Roblox cookie.
local Selection = game:GetService("Selection")
local HttpService = game:GetService("HttpService")
local ChangeHistoryService = game:GetService("ChangeHistoryService")
local ScriptEditorService = game:GetService("ScriptEditorService")

local root = script
local Config = require(root.Config)
local Api = require(root.Api)
local Snapshot = require(root.Snapshot)
local Ui = require(root.Ui)
local Agent = require(root.Agent)
local Assistant = require(root.Assistant)
local Guide = require(root.Guide)
local Tour = require(root.Tour)
local Help = require(root.Help)
local Changes = require(root.Changes)
local Funnels = require(root.Funnels)
local PlaceTools = require(root.PlaceTools)
local Sdk = require(root.Sdk)
local Tests = require(root.Tests)

local SETTING_TOKEN = "ShipLuaToken"
local SETTING_SERVER = "ShipLuaServer"
local SETTING_OPENED = "ShipLuaOpenedOnce"
local POLL_SECONDS = 3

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

-- ───────────── Panel ─────────────

local toolbar = plugin:CreateToolbar("shipLua")
local toggle = toolbar:CreateButton("ShipLuaPanel", "Open the shipLua panel: check scripts, set up funnels and work with your AI tool", "", "Open shipLua")
toggle.ClickableWhenViewportHidden = true

local info = DockWidgetPluginGuiInfo.new(Enum.InitialDockState.Right, false, false, 360, 600, 300, 320)
local widget = plugin:CreateDockWidgetPluginGui("ShipLuaPanel", info)
widget.Title = "shipLua"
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

local body = Instance.new("ScrollingFrame")
body.Size = UDim2.fromScale(1, 1)
body.BackgroundColor3 = Ui.C.bg
body.BorderSizePixel = 0
body.ScrollBarThickness = 6
body.ScrollBarImageColor3 = Ui.C.lineStrong
body.CanvasSize = UDim2.new(0, 0, 0, 0)
body.AutomaticCanvasSize = Enum.AutomaticSize.Y
body.ScrollingDirection = Enum.ScrollingDirection.Y
local layout = Instance.new("UIListLayout")
layout.SortOrder = Enum.SortOrder.LayoutOrder
layout.Padding = UDim.new(0, 10)
layout.Parent = body
local padding = Instance.new("UIPadding")
padding.PaddingLeft = UDim.new(0, 12)
padding.PaddingRight = UDim.new(0, 16)
padding.PaddingTop = UDim.new(0, 12)
padding.PaddingBottom = UDim.new(0, 12)
padding.Parent = body
body.Parent = widget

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
local view = "loading" -- loading | signedOut | pairing | home
local tab = "check" -- check | ask | fix | grow | agent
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

local function renderPlaceStatus()
	local current = placeStatus
	if type(current) ~= "table" or current.status == "linked" or current.status == "dismissed" then
		return
	end
	local card = Ui.card(body, Ui.C.accent)
	if current.status == "proposed" then
		Ui.text(card, "This game isn't in shipLua yet", { bold = true })
		Ui.text(card, "We suggested it to your studio. An owner or admin can add it here:", { size = 12, dim = true })
		Ui.copyable(card, current.reviewUrl or "")
	elseif current.status == "other_experience" and type(current.project) == "table" then
		Ui.text(card, "This place belongs to " .. tostring(current.project.name), { bold = true })
		Ui.text(card, "Checks from here still go to " .. (link and link.project.name or "the connected experience") .. ". Turn on auto-switch in shipLua Settings, Studio tab, or sign out and connect again.", { size = 12, dim = true })
	elseif current.status == "switched" and type(current.project) == "table" then
		Ui.text(card, "Now working on " .. tostring(current.project.name), { bold = true })
		Ui.text(card, "You opened one of its places, so shipLua switched to it.", { size = 12, dim = true })
	elseif current.status == "unpublished" then
		Ui.text(card, "This place isn't published yet", { bold = true })
		Ui.text(card, "Publish it once (File, Publish to Roblox) and shipLua can add it as its own experience.", { size = 12, dim = true })
	end
end

-- ───────────── Sign in ─────────────

local function checkSignedIn()
	if not token then
		view = "signedOut"
		render()
		return
	end
	local response = api:request("GET", "/studio/me")
	if response.ok then
		link = response.body.link
		view = "home"
		task.spawn(reportPlace)
	elseif response.status == 401 then
		saveToken(nil)
		view = "signedOut"
		errorText = response.message
	else
		-- Keep the token: the server may just be unreachable right now.
		view = "signedOut"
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

local function openFinding(finding: any)
	local path = finding.scriptPath
	local target = if type(path) == "string" then scriptsByPath[path] or fixScripts[path] else nil
	if not target then
		setError("That script is not in the open place any more. Run the check again.")
		return
	end
	local line = if type(finding.line) == "number" then finding.line else 1
	local opened = pcall(function()
		plugin:OpenScript(target, line)
	end)
	if not opened then
		Selection:Set({ target })
	end
end

-- ───────────── Ask ─────────────

local TASKS = {
	{ id = "UPDATE_PLAN", label = "Plan my next update" },
	{ id = "FEEDBACK_THEMES", label = "What are players saying?" },
	{ id = "MONETIZATION_REVIEW", label = "How can it earn more, fairly?" },
	{ id = "RETENTION_IDEAS", label = "How do I keep players coming back?" },
	{ id = "PLAYER_NOTES", label = "Write update notes for players" },
}

local function ask(taskId: string, question: string?)
	if busy then
		return
	end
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
		error("Sign the shipLua plugin in first: press Connect to shipLua in the panel.")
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
		render()
	end,
})

agentHandlers.setup_guide = function()
	if not link then
		error("Sign the shipLua plugin in first: press Connect to shipLua in the panel. That is step 1, connecting the game.")
	end
	local data, problem = guide:fetch()
	if not data then
		error(problem)
	end
	return data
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
		tab = "agent"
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
		description = "Draft an A/B test of one value (e.g. starting coins): name, control (today's value), test (value to try), optional metric d1_retention | playtime_per_user | payer_conversion | d7_retention. It stays a draft until the person starts it on the website.",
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
	Ui.text(body, "Check your scripts for bugs that lose data or money, set up funnels and A/B tests, and let your own AI tool work in this place with your approval.", { dim = true })
	Ui.button(body, if busy then "Starting…" else "Connect to shipLua", function()
		if not busy then
			startPairing()
		end
	end, { primary = true })
	Ui.text(body, "You will get a short code to enter on the shipLua website. No password goes through Studio.", { size = 12, dim = true })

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
	local summary = Ui.card(parent, if #findings == 0 then Ui.C.ok else nil)
	if #findings == 0 then
		Ui.text(summary, "No problems found", { bold = true, size = 15, color = Ui.C.ok })
	else
		Ui.text(summary, #findings .. (if #findings == 1 then " problem" else " problems") .. " found", { bold = true, size = 15 })
		local counts: { [string]: number } = {}
		for _, finding in findings do
			counts[finding.severity] = (counts[finding.severity] or 0) + 1
		end
		local stats = {}
		for _, severity in { "CRITICAL", "HIGH", "MEDIUM", "LOW", "INFO" } do
			if counts[severity] then
				table.insert(stats, {
					label = string.lower(severity),
					value = tostring(counts[severity]),
					color = Ui.SEVERITY_COLORS[severity],
				})
			end
		end
		Ui.stats(summary, stats)
	end
	local scanned = if run.source then run.source.scriptCount else 0
	Ui.text(summary, scanned .. " scripts checked · " .. run.findingsOpened .. " new · " .. run.findingsResolved .. " fixed since last check", { size = 12, dim = true })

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
	Ui.text(top, output.summary, { size = 13 })
	if answer.isMock then
		Ui.text(top, "Demo answer: no AI provider is connected on the server.", { size = 12, dim = true })
	end
	for _, section in output.sections do
		Ui.section(parent, section.heading)
		for index, item in section.items do
			local card = Ui.card(parent)
			Ui.text(card, index .. ". " .. item.title, { bold = true, size = 14 })
			Ui.text(card, item.detail, { size = 13 })
			Ui.text(card, "Why: " .. item.why, { size = 12, dim = true })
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

local function renderProposal(parent: Instance, proposal: any)
	local severity = if proposal.confidence == "high" then "HIGH" elseif proposal.confidence == "medium" then "MEDIUM" else "LOW"
	local card = Ui.card(parent, Ui.SEVERITY_COLORS[severity])
	Ui.badge(card, proposal.confidence .. " confidence", Ui.SEVERITY_COLORS[severity])
	Ui.text(card, proposal.title, { bold = true })
	Ui.text(card, proposal.why, { size = 13 })
	Ui.text(card, proposal.scriptPath .. ":" .. proposal.line, { size = 12, dim = true, mono = true })
	Ui.text(card, "Replace", { size = 11, dim = true })
	codeBox(card, proposal.find)
	Ui.text(card, "With", { size = 11, dim = true })
	codeBox(card, proposal.replace)
	local note = fixNotes[proposal.index]
	if proposal.decision == "applied" then
		Ui.notice(card, "success", note or "Applied in Studio. Ctrl+Z undoes it if you have not closed Studio.")
		return
	elseif proposal.decision == "dismissed" then
		Ui.badge(card, "Dismissed")
		return
	end
	if note then
		Ui.notice(card, "warning", note)
	end
	local actions = Ui.row(card)
	Ui.button(actions, "Open script", function()
		openFinding(proposal)
	end, { width = 90 })
	if fixConfirm == proposal.index then
		Ui.text(card, "Change " .. proposal.scriptPath .. " now? It is one undo step (Ctrl+Z).", { size = 12, bold = true })
		local confirm = Ui.row(card)
		Ui.button(confirm, "Yes, apply", function()
			fixConfirm = nil
			local applied, message = applyProposal(proposal)
			fixNotes[proposal.index] = message
			render()
			if applied then
				task.spawn(reportDecision, proposal, "applied")
			end
		end, { width = 90, primary = true })
		Ui.button(confirm, "Cancel", function()
			fixConfirm = nil
			render()
		end, { width = 70 })
	else
		Ui.button(actions, "Apply…", function()
			fixConfirm = proposal.index
			render()
		end, { width = 70, primary = true })
		Ui.button(actions, "Dismiss", function()
			task.spawn(reportDecision, proposal, "dismissed")
		end, { width = 70 })
	end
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

local function renderHome()
	local current = link :: Link
	Ui.header(body, current.project.name, current.org.name .. " · " .. current.user.displayName)
	renderPlaceStatus()

	local waiting = agent:waiting()
	Ui.tabs(body, {
		{ id = "check", label = "Check" },
		{ id = "ask", label = "Ask" },
		{ id = "fix", label = "Fix" },
		{ id = "grow", label = "Grow" },
		{ id = "agent", label = if waiting > 0 then "Agent " .. waiting else "Agent" },
	}, tab, function(id)
		tab = id
		errorText = nil
		render()
	end)

	if tab == "check" then
		if not current.canAudit then
			Ui.text(body, "Your role can view results but not run checks. Ask an owner or admin.", { dim = true })
		else
			Ui.button(body, if busy then "Working…" else "Check this place", runAudit, { primary = true })
			Ui.text(body, "Reads scripts and remotes from the open place. Nothing is changed, and the source is not kept after the check.", { size = 12, dim = true })
			if current.canReview then
				Ui.button(body, if aiReview then "AI review: on" else "AI review: off", function()
					aiReview = not aiReview
					plugin:SetSetting(SETTING_AI_REVIEW, aiReview)
					render()
				end, { primary = aiReview })
				Ui.text(body, "When on, the riskiest server scripts are also sent to Claude with secrets masked, kept encrypted until the review ends, then erased.", { size = 12, dim = true })
			end
		end
		if status then
			if busy then
				Ui.progress(body, status)
			else
				Ui.text(body, status, { dim = true })
			end
		end
		if report then
			renderReport(body)
		end
	elseif tab == "fix" then
		renderFixes(current)
	elseif tab == "grow" then
		Ui.tabs(body, {
			{ id = "funnels", label = "Funnels" },
			{ id = "tests", label = "A/B tests" },
		}, growTab, function(id)
			growTab = id
			render()
		end)
		guide:render(body)
		if growTab == "tests" then
			tests:render(body)
		else
			funnels:render(body)
		end
	elseif tab == "agent" then
		assistant:render(body)
		agent:render(body, Config.siteBase)
	else
		if not current.canAsk then
			Ui.text(body, "Your role cannot ask the assistant. Ask an owner or admin.", { dim = true })
		else
			Ui.button(body, "Set up funnels", openFunnels, { primary = true })
			for _, item in TASKS do
				Ui.button(body, item.label, function()
					task.spawn(ask, item.id)
				end)
			end
			local box = Ui.input(body, "Or ask anything about your game…", true)
			Ui.button(body, "Ask", function()
				local question = box.Text
				if string.find(string.lower(question), "funnel", 1, true) then
					-- Funnels are set up here, not described: open the setup flow.
					openFunnels()
				elseif #question >= 3 then
					task.spawn(ask, "QUESTION", question)
				end
			end)
		end
		if status then
			if busy then
				Ui.progress(body, status)
			else
				Ui.text(body, status, { dim = true })
			end
		end
		if answer then
			renderAnswer(body)
		end
		Ui.text(body, "For a full update plan with the best time to ship and a lead-up event, open Update plans for this game on the shipLua website.", { size = 11, dim = true })
	end

	local footer = Ui.list(body, 4)
	Ui.text(footer, "Full history, team and settings:", { size = 12, dim = true })
	Ui.copyable(footer, current.dashboardUrl)
	Ui.button(footer, "Sign out of this Studio", signOut)
	Ui.button(footer, "Take the tour", function()
		tour:start()
	end)
	Ui.button(footer, "Install help", openHelp)
end

render = function()
	Ui.clear(body)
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
		Ui.text(body, "Connecting…", { dim = true })
	elseif view == "signedOut" then
		renderSignedOut()
	elseif view == "pairing" then
		renderPairing()
	elseif link then
		renderHome()
	end
	Ui.text(body, "shipLua plugin v" .. Config.version, { size = 11, dim = true })
end

render()
-- Light or dark: follow the Studio theme, like Studio's own panels.
local themeConnection = Ui.onThemeChanged(function()
	body.BackgroundColor3 = Ui.C.bg
	body.ScrollBarImageColor3 = Ui.C.lineStrong
	render()
end)
plugin.Unloading:Connect(function()
	if themeConnection then
		themeConnection:Disconnect()
	end
end)
task.spawn(checkSignedIn)
task.spawn(function()
	while true do
		checkForUpdate()
		task.wait(UPDATE_CHECK_SECONDS)
	end
end)
