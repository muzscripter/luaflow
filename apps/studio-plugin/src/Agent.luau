-- Agent mode: the person's own AI tool works in this place through the shipLua CLI. Each
-- assistant reply arrives as one batch of changes; the approval mode decides whether it waits
-- for the person. Every batch shows a diff, is applied as one undo step, and anything that
-- touches purchases waits for the person whatever the mode.
local HttpService = game:GetService("HttpService")

local Bridge = require(script.Parent.Bridge)
local Changes = require(script.Parent.Changes)
local Highlight = require(script.Parent.Highlight)
local Config = require(script.Parent.Config)
local Ui = require(script.Parent.Ui)

local Agent = {}
Agent.__index = Agent

local SETTING_MODE = "ShipLuaAgentMode"
local SETTING_CODE = "ShipLuaBridgeCode"
local SETTING_ON = "ShipLuaBridgeOn"
local MAX_WAIT = 50
local HISTORY = 30

Agent.MODES = {
	{ id = "manual", label = "Ask before edits", detail = "Ask me before every change." },
	{ id = "accept_edits", label = "Accept edits", detail = "Apply script edits right away; ask before creating, deleting or changing anything else." },
	{ id = "plan", label = "Plan", detail = "Only propose. Nothing changes; the proposal stays here to read." },
	{ id = "auto", label = "Auto", detail = "Apply changes right away. Anything that touches purchases still waits for me." },
}

export type Batch = {
	id: string,
	summary: string,
	changes: { Changes.Change },
	previews: { Changes.Preview },
	liveImpact: boolean,
	forceApproval: boolean,
	activity: string,
	status: string,
	message: string?,
	-- Why "Show line" could not open the script, shown on the waiting card.
	showLineError: string?,
}

export type Context = {
	plugin: Plugin,
	render: () -> (),
	-- Tells shipLua the place changed, so open dashboards refresh. No-op when signed out.
	report: (kind: string, count: number) -> (),
	info: () -> { [string]: any },
	handlers: { [string]: (args: { [string]: any }) -> any },
	-- Called when a change starts waiting for the person.
	onWaiting: () -> (),
}

function Agent.new(ctx: Context)
	local self = setmetatable({}, Agent)
	self.ctx = ctx
	local mode = ctx.plugin:GetSetting(SETTING_MODE)
	self.mode = if type(mode) == "string" then mode else "manual"
	local code = ctx.plugin:GetSetting(SETTING_CODE)
	self.code = if type(code) == "string" then code else ""
	self.batches = {} :: { Batch }
	-- Set by "Allow for this chat"; New clears it.
	self.allowChat = false
	local handlers = table.clone(ctx.handlers)
	handlers.apply_changes = function(args)
		return self:submit(args)
	end
	handlers.change_status = function(args)
		for _, batch in self.batches do
			if batch.id == args.batchId then
				return self:describe(batch)
			end
		end
		error("No change with that id in this Studio session.")
	end
	handlers.history = function()
		local out = {}
		for _, batch in self.batches do
			table.insert(out, { batchId = batch.id, summary = batch.summary, status = batch.status, changes = #batch.changes, message = batch.message })
		end
		return { batches = out }
	end
	self.bridge = Bridge.new(Config.bridgePort, handlers, function()
		local info = ctx.info()
		info.mode = self.mode
		return info
	end, ctx.render)
	if ctx.plugin:GetSetting(SETTING_ON) == true and self.code ~= "" then
		-- Deferred: the panel finishes building before the first redraw.
		task.defer(function()
			self.bridge:start(self.code)
		end)
	end
	return self
end

function Agent:describe(batch: Batch): { [string]: any }
	local previews = {}
	for _, preview in batch.previews do
		table.insert(previews, { title = preview.title, problem = preview.error })
	end
	return {
		batchId = batch.id,
		status = if batch.status == "waiting" then "waiting_for_approval" else batch.status,
		summary = batch.summary,
		message = batch.message
			or (if batch.status == "waiting" then "Waiting for the person to approve it in the shipLua panel. Call get_change_status later." else nil),
		changes = previews,
		touchesPurchases = batch.liveImpact,
	}
end

function Agent:apply(batch: Batch)
	local ok, message, count = Changes.applyBatch(batch.summary, batch.changes)
	batch.status = if ok then "applied" else "failed"
	batch.message = message
	if ok then
		task.spawn(self.ctx.report, batch.activity, count)
	end
	self.ctx.render()
end

-- One reply from the AI tool. Returns its status once decided, or "waiting" after a while.
function Agent:submit(args: { [string]: any }): { [string]: any }
	if type(args.changes) ~= "table" or #args.changes == 0 then
		error("changes is empty.")
	end
	local previews = {}
	local touches = args.liveImpact == true
	local pending = Changes.created(args.changes)
	for _, change in args.changes do
		table.insert(previews, Changes.preview(change, pending))
		touches = touches or Changes.touchesRobux(change)
	end
	local batch: Batch = {
		id = HttpService:GenerateGUID(false),
		summary = string.sub(tostring(args.summary or "Changes from your AI tool"), 1, 200),
		changes = args.changes,
		previews = previews,
		liveImpact = touches,
		forceApproval = args.forceApproval == true,
		activity = if type(args.activity) == "string" then args.activity else "changes_applied",
		status = "waiting",
		message = nil,
	}
	table.insert(self.batches, 1, batch)
	while #self.batches > HISTORY do
		table.remove(self.batches)
	end
	local allEdits = true
	for _, change in batch.changes do
		allEdits = allEdits and Changes.isScriptEdit(change)
	end
	local mustAsk = batch.liveImpact or batch.forceApproval
	if self.mode == "plan" and not batch.forceApproval then
		batch.status = "planned"
		batch.message = "Plan mode: recorded as a proposal. Nothing was changed."
	elseif not mustAsk and (self.allowChat or self.mode == "auto" or (self.mode == "accept_edits" and allEdits)) then
		self:apply(batch)
	end
	if batch.status == "waiting" then
		self.ctx.onWaiting()
	end
	self.ctx.render()
	local deadline = os.clock() + math.min(tonumber(args.waitMs) or 45000, MAX_WAIT * 1000) / 1000
	while batch.status == "waiting" and os.clock() < deadline do
		task.wait(0.5)
	end
	return self:describe(batch)
end

function Agent:setMode(mode: string)
	self.mode = mode
	self.ctx.plugin:SetSetting(SETTING_MODE, mode)
	self.ctx.render()
end

function Agent:connect(code: string)
	self.code = string.upper(string.gsub(code, "[^%a]", ""))
	self.ctx.plugin:SetSetting(SETTING_CODE, self.code)
	self.ctx.plugin:SetSetting(SETTING_ON, true)
	self.bridge:start(self.code)
end

function Agent:disconnect()
	self.ctx.plugin:SetSetting(SETTING_ON, false)
	self.bridge:stop()
end

function Agent:waiting(): number
	local count = 0
	for _, batch in self.batches do
		if batch.status == "waiting" then
			count += 1
		end
	end
	return count
end

local STATUS_WORDS = {
	waiting = "Waiting for you",
	applied = "Applied",
	rejected = "Rejected",
	planned = "Proposed only",
	failed = "Failed, put back",
}

-- One waiting reply as Claudio's permission card: what it changes, the diff, and Allow, Allow for
-- this chat or Deny. Allow for this chat applies later replies in this chat without asking,
-- except anything that touches purchases, which always waits.
local function renderBatch(self, parent: Instance, batch: Batch)
	-- What it will do, as tool lines above the card ("● Edit ServerScriptService.Shop").
	for _, preview in batch.previews do
		Ui.step(parent, preview.title, if preview.error then Ui.C.danger else Ui.C.fg2)
	end
	local count = #batch.previews
	local card = Ui.permission(parent, {
		title = if count == 1 then "Apply this change?" else "Apply these " .. count .. " changes?",
		warning = if batch.liveImpact then "This touches purchases. Check every price and product before you allow it." else nil,
		onAllow = function()
			if batch.status == "waiting" then
				self:apply(batch)
			end
		end,
		onAllowChat = if batch.liveImpact or batch.forceApproval
			then nil
			else function()
				self.allowChat = true
				if batch.status == "waiting" then
					self:apply(batch)
				end
			end,
		onDeny = function()
			if batch.status == "waiting" then
				batch.status = "rejected"
				batch.message = "The person rejected this change. Nothing was changed."
				self.ctx.render()
			end
		end,
	})
	Ui.text(card, batch.summary, { size = 12, dim = true })
	for _, preview in batch.previews do
		if count > 1 then
			Ui.text(card, preview.title, { mono = true, dim = true })
		end
		if preview.error then
			Ui.text(card, preview.error, { size = 12, color = Ui.C.danger })
		elseif #preview.lines > 0 then
			Ui.diff(card, preview.lines)
		end
	end
	local edit = Highlight.firstEdit(batch.changes)
	if edit then
		if batch.showLineError then
			Ui.notice(card, "warning", batch.showLineError)
		end
		Ui.button(card, "Show line", function()
			batch.showLineError = Highlight.showChange(self.ctx.plugin, edit)
			if batch.showLineError then
				self.ctx.render()
			end
		end, { small = true })
	end
end

-- The replies waiting for the person, at the end of the chat like Claudio's permission card.
function Agent:renderWaiting(body: Instance): number
	local count = 0
	for _, batch in self.batches do
		if batch.status == "waiting" then
			count += 1
			renderBatch(self, body, batch)
		end
	end
	if count > 0 then
		Ui.progress(body, "Waiting for you · each reply is one Ctrl+Z")
	end
	return count
end

function Agent:render(body: Instance, siteBase: string)
	local state = self.bridge.state
	Ui.section(body, "Your AI tool", "Claude Code, Codex or Cursor can read this place and propose changes through the shipLua CLI. You approve them here.")
	local card = Ui.card(body, if state.connected then Ui.C.ok else nil)
	if not state.running then
		Ui.text(card, "1. Install the shipLua CLI, then run \"shiplua bridge\" (or add shiplua-mcp to your AI tool).", { size = 12, dim = true })
		Ui.text(card, "The CLI needs Node.js 20 or newer. Check with: node --version. No Node yet? Windows: winget install OpenJS.NodeJS.LTS. Mac: brew install node, or nodejs.org. Then open a new terminal. Steps: " .. siteBase .. "/install", { size = 12, dim = true })
		Ui.text(card, "Windows (PowerShell)", { size = 11, dim = true })
		Ui.copyable(card, "irm " .. siteBase .. "/cli/install.ps1 -OutFile $env:TEMP\\shiplua-install.ps1", true)
		Ui.copyable(card, "powershell -ExecutionPolicy Bypass -File $env:TEMP\\shiplua-install.ps1", true)
		Ui.text(card, "Windows Security blocked the install? This can be a false positive. Keep Windows Security enabled. Check Protection history for the detection name, update security definitions, and retry the official download. If it is still blocked, stop and contact shipLua support with the detection name.", { size = 12, dim = true })
		Ui.text(card, "macOS (Terminal)", { size = 11, dim = true })
		Ui.copyable(card, "curl -fsSL " .. siteBase .. "/cli/install.sh | sh", true)
		Ui.text(card, "2. Enter the bridge code it shows:", { size = 12, dim = true })
		local box = Ui.input(card, "ABCD-EFGH")
		box.Text = self.code
		Ui.button(card, "Connect AI tools", function()
			if #string.gsub(box.Text, "[^%a]", "") == 8 then
				self:connect(box.Text)
			end
		end, { primary = true })
		Ui.text(card, "Setup for each tool: " .. siteBase .. "/docs/ai-setup", { size = 11, dim = true })
	else
		Ui.text(card, if state.connected then "Connected to shiplua on this computer" else "AI tool bridge offline, trying again…", { bold = true, color = if state.connected then Ui.C.ok else Ui.C.warn })
		if not state.connected then
			Ui.text(card, "Is \"shiplua bridge\" (or your AI tool) still running on this computer? Changes wait here until it is back.", { size = 12, dim = true })
		end
		if state.problem then
			Ui.text(card, state.problem, { size = 12, dim = true })
		end
		local cli = state.cli
		if cli and type(cli.latest) == "string" and type(cli.version) == "string" and cli.latest ~= cli.version then
			Ui.text(card, "shiplua " .. cli.latest .. " is out. It updates itself when idle; restart it after.", { size = 12, dim = true })
		end
		Ui.button(card, "Disconnect", function()
			self:disconnect()
		end)
	end

	Ui.section(body, "When your AI tool changes something")
	Ui.choice(body, Agent.MODES :: any, self.mode, function(id)
		self:setMode(id)
	end)

	local waiting = {}
	local done = {}
	for _, batch in self.batches do
		table.insert(if batch.status == "waiting" then waiting else done, batch)
	end
	if #waiting > 0 then
		Ui.section(body, "Waiting for you", "Each change shows what it does. Approve applies the whole reply as one Ctrl+Z.")
		for _, batch in waiting do
			renderBatch(self, body, batch)
		end
	end
	if #done > 0 then
		Ui.section(body, "This session")
		for index, batch in done do
			if index > 8 then
				break
			end
			local row = Ui.card(body)
			Ui.text(row, batch.summary, { size = 13, bold = true })
			Ui.text(row, (STATUS_WORDS[batch.status] or batch.status) .. (if batch.message then ": " .. batch.message else ""), {
				size = 12,
				color = if batch.status == "failed" then Ui.C.danger elseif batch.status == "applied" then Ui.C.ok else Ui.C.fg2,
			})
		end
	end
end

return Agent
