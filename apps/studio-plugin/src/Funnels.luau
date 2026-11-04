-- Funnel setup in Studio, one question at a time: how the code is edited, the SDK, the steps
-- shipLua proposes (join → core action → first reward → first purchase → day-1 return), a diff
-- of every line it would add, and only after Approve: the code goes in as one undo step and the
-- funnel is saved on the dashboard, which shows it before the first event arrives.
local AssetService = game:GetService("AssetService")

local Changes = require(script.Parent.Changes)
local Sdk = require(script.Parent.Sdk)
local Snapshot = require(script.Parent.Snapshot)
local Ui = require(script.Parent.Ui)

local Funnels = {}
Funnels.__index = Funnels

export type Context = {
	api: () -> any,
	render: () -> (),
	siteBase: string,
	report: (kind: string, count: number) -> (),
}

type Choice = { enabled: boolean, label: string?, placement: number }

function Funnels.new(ctx: Context)
	local self = setmetatable({}, Funnels)
	self.ctx = ctx
	self.stage = "route" -- route | planning | sdk | steps | preview | done | files | paste
	self.route = "studio"
	self.plan = nil :: any
	self.choices = {} :: { [string]: Choice }
	self.includeFix = true
	self.notice = nil :: { kind: string, text: string }?
	self.saved = nil :: any
	self.status = nil :: any
	self.busy = false
	self.sdkFiles = nil :: any
	self.serial = 0
	self.placeCount = 1
	-- The plan's code is already in the place: never offer the same edits again.
	self.applied = false
	self.saveProblem = nil :: string?
	self.sdkAddressMissing = false
	-- Goes up when the SDK or funnel code changes, so the setup card reads itself again.
	self.revision = 0
	return self
end

-- How many places the published game has. Funnel code goes into the open place only.
local function countPlaces(): number
	if game.GameId <= 0 then
		return 1
	end
	local ok, pages = pcall(function()
		return AssetService:GetGamePlacesAsync()
	end)
	if not ok then
		return 1
	end
	local total = 0
	while true do
		for _ in pages:GetCurrentPage() do
			total += 1
		end
		if pages.IsFinished or total > 50 then
			break
		end
		local advanced = pcall(function()
			pages:AdvanceToNextPageAsync()
		end)
		if not advanced then
			break
		end
	end
	return math.max(total, 1)
end

function Funnels:say(kind: string, text: string)
	self.notice = { kind = kind, text = text }
	self.ctx.render()
end

-- Reads the place's scripts and asks shipLua for the plan. Used by the panel and the AI tool.
function Funnels:fetchPlan(): (any, string?)
	local snapshot = Snapshot.collect()
	if snapshot.error or not snapshot.json then
		return nil, snapshot.error or "The place could not be read."
	end
	local query = "/studio/funnel-setup/plan?published=" .. (if game.PlaceId > 0 then "1" else "0")
	local response = self.ctx.api():request("POST", query, snapshot.json, true)
	if not response.ok then
		return nil, response.message
	end
	return response.body.plan, nil
end

function Funnels:loadPlan()
	if self.busy then
		return
	end
	self.busy = true
	self.stage = "planning"
	self.notice = nil
	self.ctx.render()
	local plan, problem = self:fetchPlan()
	self.busy = false
	if not plan then
		self.stage = "route"
		self:say("error", problem or "shipLua could not plan the funnel.")
		return
	end
	self.plan = plan
	self.applied = false
	self.saveProblem = nil
	self.sdkAddressMissing = Sdk.needsAddress()
	self.placeCount = countPlaces()
	self.choices = {}
	for _, step in plan.steps do
		self.choices[step.key] = { enabled = true, label = nil, placement = 1 }
	end
	if self.route == "paste" then
		self.stage = "paste"
	elseif plan.sdk.state == "missing" or plan.sdk.state == "outdated" or self.sdkAddressMissing then
		self.stage = "sdk"
	else
		self.stage = "steps"
	end
	self.ctx.render()
end

-- The edits for the steps that are kept, each shared edit once, as changes for the place.
function Funnels:selectedChanges(): { Changes.Change }
	local plan = self.plan
	local seen: { [string]: boolean } = {}
	local out: { Changes.Change } = {}
	local function add(placement: any)
		if not placement then
			return
		end
		for _, edit in placement.edits do
			if not seen[edit.id] then
				seen[edit.id] = true
				if edit.op == "create_script" then
					table.insert(out, { op = "create_script", parentPath = edit.parentPath, name = edit.name, className = edit.className, source = edit.text })
				elseif edit.op == "prepend" then
					table.insert(out, { op = "prepend", path = edit.scriptPath, text = edit.text })
				else
					table.insert(out, { op = "insert_after", path = edit.scriptPath, anchor = edit.anchor, text = edit.text })
				end
			end
		end
	end
	for _, step in plan.steps do
		local choice = self.choices[step.key]
		if choice and choice.enabled and not step.alreadyTracked then
			add(step.placements[choice.placement])
		end
	end
	if self.includeFix then
		add(plan.purchaseFix)
	end
	return out
end

function Funnels:keptSteps(): { { key: string, label: string? } }
	local steps = {}
	for _, step in self.plan.steps do
		local choice = self.choices[step.key]
		if choice and choice.enabled then
			table.insert(steps, { key = step.key, label = choice.label })
		end
	end
	return steps
end

-- Saves the dashboard funnel. Returns the saved funnel, or nil and why.
function Funnels:save(steps: any, name: string?): (any, string?)
	local response = self.ctx.api():request("POST", "/studio/funnel-setup/funnel", {
		name = name or "New player journey",
		steps = steps,
	})
	if not response.ok then
		return nil, response.message
	end
	return response.body, nil
end

function Funnels:fetchStatus(): any
	local response = self.ctx.api():request("GET", "/studio/funnel-setup/status")
	return if response.ok then response.body else nil
end

-- After saving: "waiting for first events" until they arrive, while the panel is open.
function Funnels:watch()
	self.serial += 1
	local serial = self.serial
	task.spawn(function()
		for _ = 1, 40 do
			if serial ~= self.serial then
				return
			end
			local status = self:fetchStatus()
			if serial ~= self.serial then
				return
			end
			if status then
				self.status = status
				self.ctx.render()
				if status.state == "live" then
					return
				end
			end
			task.wait(15)
		end
	end)
end

function Funnels:finish()
	local steps = self:keptSteps()
	if #steps < 2 then
		self:say("warning", "Keep at least two steps for a funnel.")
		return
	end
	local saved, problem = self:save(steps, nil)
	if not saved then
		-- The code stays in; only the dashboard funnel is missing. Show that, not the edits again.
		self.saveProblem = tostring(problem or "shipLua did not answer.")
		self.notice = nil
		self.stage = "unsaved"
		self.ctx.render()
		return
	end
	self.saved = saved
	self.saveProblem = nil
	self.stage = "done"
	self.ctx.render()
	self:watch()
end

function Funnels:approve()
	if self.busy then
		return
	end
	local changes = if self.applied then {} else self:selectedChanges()
	if #changes == 0 then
		self:finish()
		return
	end
	self.busy = true
	local ok, message, count = Changes.applyBatch("Add funnel tracking", changes)
	self.busy = false
	if not ok then
		self:say("error", message)
		return
	end
	self.applied = true
	self.revision += 1
	task.spawn(self.ctx.report, "funnel_code_applied", count)
	self.notice = { kind = "success", text = message }
	self:finish()
end

-- From the setup card's "Start with the SDK": read the place and go straight to the SDK step
-- (or to the funnel steps when the SDK is already fine).
function Funnels:startSdk()
	if self.busy then
		return
	end
	self.route = "studio"
	self.notice = nil
	self.sdkFiles = nil
	task.spawn(function()
		self:loadPlan()
	end)
end

function Funnels:installSdk()
	if self.busy then
		return
	end
	self.busy = true
	self.ctx.render()
	local files = self.sdkFiles
	local ok, message = Changes.applyBatch("Add the shipLua SDK " .. files.version, Sdk.changes(files))
	self.busy = false
	if ok then
		self.revision += 1
		task.spawn(self.ctx.report, "sdk_installed", 1)
		self.sdkFiles = nil
		self.notice = {
			kind = "success",
			text = message .. " Finish the SDK setup with your ingest key (SDK setup on the website), then funnels start counting.",
		}
		-- Plan again, so the edits load the SDK from where it now is.
		self:loadPlan()
	else
		self:say("error", message)
	end
end

-- ───────────── View ─────────────

function Funnels:renderRoute(body: Instance)
	Ui.section(body, "Set up funnels", "See where new players drop off: joins, does the main thing, gets a reward, buys, comes back the next day.")
	Ui.text(body, "How do you edit this game's code?", { bold = true, size = 13 })
	Ui.choice(body, {
		{ id = "studio", label = "In Studio", detail = "shipLua shows every line it adds and adds it after you approve.", recommended = true },
		{ id = "files", label = "In files (Rojo, Argon or Wally)", detail = "Studio edits would be overwritten by your sync, so the change goes into your files." },
		{ id = "paste", label = "I'll paste the code myself", detail = "You get each line and where it goes." },
	}, self.route, function(id)
		self.route = id
		self.ctx.render()
	end)
	Ui.button(body, if self.busy then "Reading the place…" else "Continue", function()
		if self.route == "files" then
			self.stage = "files"
			self.ctx.render()
		else
			task.spawn(function()
				self:loadPlan()
			end)
		end
	end, { primary = true })
end

function Funnels:renderFiles(body: Instance)
	local site = self.ctx.siteBase
	Ui.section(body, "Set up funnels in your project files")
	Ui.text(body, "Run this in your project folder (where default.project.json is). It shows each change and asks before writing:", { size = 12, dim = true })
	Ui.copyable(body, "shiplua setup funnel", true)
	Ui.text(body, "No shipLua CLI yet? Install it:", { size = 12, dim = true })
	Ui.copyable(body, "irm " .. site .. "/cli/install.ps1 -OutFile $env:TEMP\\shiplua-install.ps1", true)
	Ui.copyable(body, "powershell -ExecutionPolicy Bypass -File $env:TEMP\\shiplua-install.ps1", true)
	Ui.text(body, "Windows Security blocked the install? This can be a false positive. Keep Windows Security enabled. Check Protection history for the detection name, update security definitions, and retry the official download. If it is still blocked, stop and contact shipLua support with the detection name.", { size = 12, dim = true })
	Ui.copyable(body, "curl -fsSL " .. site .. "/cli/install.sh | sh", true)
	Ui.text(body, "Or ask your AI tool (Claude Code, Codex, Cursor) connected to shipLua MCP: \"Set up funnels with shipLua.\" It runs the same steps and asks you to approve the code. Guide: " .. site .. "/docs/ai-setup", { size = 12, dim = true })
	Ui.text(body, "Using Wally? Add shiplua = \"shiplua/shiplua@latest\" to wally.toml; \"shiplua update\" keeps it current.", { size = 12, dim = true })
	Ui.button(body, "Back", function()
		self.stage = "route"
		self.ctx.render()
	end)
end

function Funnels:renderWarnings(body: Instance)
	if self.placeCount > 1 then
		Ui.notice(body, "info", "This game has " .. self.placeCount .. " places. The code goes into the place that is open; open the others and set up funnels there too. The dashboard funnel counts all of them.")
	end
	for _, warning in self.plan.warnings do
		if warning.code ~= "sdk_missing" and warning.code ~= "sdk_outdated" then
			Ui.notice(body, if warning.code == "unpublished" or warning.code == "sdk_not_started" then "warning" else "info", warning.message)
		end
	end
end

function Funnels:renderSdk(body: Instance)
	local plan = self.plan
	local missing = plan.sdk.state == "missing"
	local outdated = plan.sdk.state == "outdated"
	Ui.section(body, if missing then "First, the shipLua SDK" else "First, update the shipLua SDK")
	Ui.text(body, if missing
		then "Funnel steps are sent by the shipLua SDK, and this place does not have it yet."
		elseif outdated then "This place has SDK " .. tostring(plan.sdk.version) .. "; " .. plan.sdk.latest .. " is out. Update it so every step is counted the same way."
		else "The SDK in this place does not know where to send events yet: it was added before shipLua filled in its server address. Updating it fills that in, and nothing else changes.", { size = 13 })
	if not self.sdkFiles then
		Ui.button(body, if self.busy then "Downloading…" else (if missing then "Show what it adds" else "Show what it updates"), function()
			if self.busy then
				return
			end
			self.busy = true
			self.ctx.render()
			task.spawn(function()
				local files, problem = Sdk.fetch(self.ctx.siteBase)
				self.busy = false
				if files then
					self.sdkFiles = files
					self.ctx.render()
				else
					self:say("error", problem or "The SDK could not be downloaded.")
				end
			end)
		end, { primary = true })
	else
		local card = Ui.card(body, Ui.C.brand)
		for _, line in Sdk.describe(self.sdkFiles) do
			Ui.text(card, line, { size = 12, mono = true, dim = true })
		end
		Ui.button(body, if self.busy then "Working…" else (if missing then "Approve and add the SDK" else "Approve and update"), function()
			task.spawn(function()
				self:installSdk()
			end)
		end, { primary = true })
	end
	Ui.button(body, "Skip for now", function()
		self.stage = "steps"
		self.ctx.render()
	end)
end

function Funnels:renderSteps(body: Instance)
	Ui.section(body, "Do these steps look right?", "Skip or rename any step. shipLua found where each happens in your scripts.")
	self:renderWarnings(body)
	for index, step in self.plan.steps do
		local choice = self.choices[step.key]
		local card = Ui.card(body, if choice.enabled then Ui.C.brand else nil)
		Ui.text(card, index .. ". " .. (choice.label or step.label), { bold = true, color = if choice.enabled then nil else Ui.C.fg3 })
		if step.alreadyTracked then
			Ui.text(card, "Already tracked in your scripts. Nothing to add.", { size = 12, dim = true })
		elseif #step.placements == 0 then
			Ui.text(card, "No safe spot found. You'll get one line to paste after setup.", { size = 12, dim = true })
		else
			local placement = step.placements[choice.placement]
			Ui.text(card, placement.label .. (if placement.scriptPath then " · " .. placement.scriptPath else ""), { size = 12, dim = true })
		end
		if choice.enabled then
			Ui.text(card, step.why, { size = 12, dim = true })
		end
		local actions = Ui.row(card)
		Ui.button(actions, if choice.enabled then "Skip" else "Keep", function()
			choice.enabled = not choice.enabled
			self.ctx.render()
		end, { width = 60 })
		if choice.enabled and #step.placements > 1 then
			Ui.button(actions, "Other spot (" .. choice.placement .. "/" .. #step.placements .. ")", function()
				choice.placement = choice.placement % #step.placements + 1
				self.ctx.render()
			end, { width = 120 })
		end
		if choice.enabled then
			local rename = Ui.input(card, "Rename this step (optional)")
			rename.Text = choice.label or ""
			rename.FocusLost:Connect(function()
				local value = string.sub(string.gsub(rename.Text, "^%s+", ""), 1, 60)
				choice.label = if value ~= "" then value else nil
			end)
		end
	end
	if self.plan.purchaseFix then
		local card = Ui.card(body, if self.includeFix then Ui.C.ok else nil)
		Ui.text(card, "Also fix purchase tracking", { bold = true })
		Ui.text(card, "Your ProcessReceipt does not record purchases. shipLua adds TrackDeveloperProduct so each receipt counts once (by its PurchaseId).", { size = 12, dim = true })
		Ui.button(card, if self.includeFix then "Included" else "Not included", function()
			self.includeFix = not self.includeFix
			self.ctx.render()
		end, { width = 110, primary = self.includeFix })
	end
	Ui.button(body, "Looks right", function()
		self.stage = "preview"
		self.notice = nil
		self.ctx.render()
	end, { primary = true })
end

function Funnels:renderPreview(body: Instance)
	local changes = self:selectedChanges()
	Ui.section(body, "Want me to add the tracking code?", "You approve it first. This is every line that would change; one Ctrl+Z undoes all of it.")
	local blocked = false
	if #changes == 0 then
		Ui.text(body, "Nothing to add: every step you kept is already tracked.", { size = 13 })
	end
	for _, change in changes do
		local preview = Changes.preview(change)
		local card = Ui.card(body)
		Ui.text(card, preview.title, { size = 12, mono = true, dim = true })
		if preview.error then
			blocked = true
			Ui.text(card, preview.error, { size = 12, color = Ui.C.danger })
		else
			Ui.diff(card, preview.lines)
		end
	end
	if blocked then
		Ui.notice(body, "warning", "Some scripts changed since shipLua read them. Read the place again to get fresh changes.")
		Ui.button(body, "Read the place again", function()
			task.spawn(function()
				self:loadPlan()
			end)
		end, { primary = true })
	else
		Ui.button(body, if self.busy then "Adding…" else (if #changes == 0 then "Save the funnel" else "Approve and add"), function()
			task.spawn(function()
				self:approve()
			end)
		end, { primary = true })
	end
	Ui.button(body, "Back to the steps", function()
		self.stage = "steps"
		self.ctx.render()
	end)
end

function Funnels:renderSnippets(body: Instance, manualOnly: boolean)
	for _, step in self.plan.steps do
		local choice = self.choices[step.key]
		if choice and choice.enabled and not step.alreadyTracked and (not manualOnly or #step.placements == 0) then
			local where = step.placements[choice.placement]
			Ui.text(body, step.label .. (if where and where.scriptPath then " · " .. where.scriptPath else ""), { bold = true, size = 13 })
			local box = Ui.copyable(body, step.snippet, true)
			box.MultiLine = true
			box.TextWrapped = true
			box.TextSize = 12
			box.AutomaticSize = Enum.AutomaticSize.Y
		end
	end
end

function Funnels:renderPaste(body: Instance)
	Ui.section(body, "Paste these lines", "Each goes in a server script, where that moment happens. Then save the funnel.")
	self:renderWarnings(body)
	self:renderSnippets(body, false)
	Ui.button(body, "Save the funnel on the dashboard", function()
		task.spawn(function()
			self:finish()
		end)
	end, { primary = true })
end

function Funnels:renderDone(body: Instance)
	Ui.section(body, "Your funnel is on the dashboard")
	Ui.copyable(body, tostring(self.saved.dashboardUrl))
	local status = self.status
	if status then
		local card = Ui.card(body, if status.state == "live" then Ui.C.ok else Ui.C.brand)
		Ui.text(card, status.message, { size = 13 })
		for _, step in status.steps do
			Ui.text(card, step.event .. ": " .. step.players .. " players (7 days)", { size = 12, mono = true, dim = true })
		end
	else
		Ui.progress(body, "Waiting for first events…")
	end
	self:renderSnippets(body, true)
	Ui.button(body, "Set up again", function()
		self.serial += 1
		self.stage = "route"
		self.saved = nil
		self.status = nil
		self.ctx.render()
	end)
end

function Funnels:render(body: Instance)
	if self.notice then
		Ui.notice(body, self.notice.kind :: any, self.notice.text)
	end
	if self.stage == "planning" then
		Ui.progress(body, "Reading your scripts to find each step…")
	elseif self.stage == "files" then
		self:renderFiles(body)
	elseif self.stage == "sdk" then
		self:renderSdk(body)
	elseif self.stage == "steps" then
		self:renderSteps(body)
	elseif self.stage == "preview" then
		self:renderPreview(body)
	elseif self.stage == "paste" then
		self:renderPaste(body)
	elseif self.stage == "done" then
		self:renderDone(body)
	elseif self.stage == "unsaved" then
		self:renderUnsaved(body)
	else
		self:renderRoute(body)
	end
end

-- The code went in but the dashboard funnel was not saved (for example the plan's funnel limit).
function Funnels:renderUnsaved(body: Instance)
	local card = Ui.card(body, Ui.C.warn)
	Ui.text(card, "The tracking code is in your place", { bold = true, color = Ui.C.ok })
	Ui.text(card, "The funnel is not on your dashboard yet: " .. (self.saveProblem or ""), { size = 13 })
	Ui.text(card, "Nothing else needs adding, so these edits will not be offered again. Ctrl+Z undoes the code if you want it out.", { size = 12, dim = true })
	local link = string.match(self.saveProblem or "", "https://%S+")
	if link then
		Ui.copyable(card, (string.gsub(link, "[%.,]+$", "")))
	end
	local actions = Ui.row(card)
	Ui.button(actions, if self.busy then "Saving…" else "Try saving again", function()
		task.spawn(function()
			self:finish()
		end)
	end, { primary = true, width = 130 })
	Ui.button(actions, "Done", function()
		self.stage = "route"
		self.plan = nil
		self.saveProblem = nil
		self.ctx.render()
	end, { width = 70 })
end

-- For the AI tool: plan, save and status through this plugin's own sign-in.
function Funnels:handlers(): { [string]: (args: any) -> any }
	return {
		funnel_plan = function()
			local plan, problem = self:fetchPlan()
			if not plan then
				error(problem)
			end
			return plan
		end,
		funnel_save = function(args)
			local saved, problem = self:save(args.steps, args.name)
			if not saved then
				error(problem)
			end
			return saved
		end,
		funnel_status = function()
			local status = self:fetchStatus()
			if not status then
				error("shipLua did not answer. Check the plugin is signed in.")
			end
			return status
		end,
		sdk_version = function()
			local _, version = Sdk.find()
			return { version = version }
		end,
	}
end


return Funnels
