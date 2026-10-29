-- A/B tests from Studio: draft a test of one value (starting coins, a price, a difficulty), get
-- the line that reads it in game, see results with significance, and start or stop a test after
-- confirming. Starting changes what live players get, so it is a button only (never an AI tool)
-- and the server lets only roles with release rights do it.
local Ui = require(script.Parent.Ui)

local Tests = {}
Tests.__index = Tests

export type Context = {
	api: () -> any,
	render: () -> (),
}

local METRICS = {
	{ id = "d1_retention", label = "Day-1 return", detail = "Share of new players who come back the next day.", recommended = true },
	{ id = "playtime_per_user", label = "Playtime", detail = "Minutes played per player." },
	{ id = "payer_conversion", label = "Players who buy", detail = "Share of players who make a purchase." },
	{ id = "d7_retention", label = "Day-7 return", detail = "Share of new players still playing a week later." },
}

function Tests.new(ctx: Context)
	local self = setmetatable({}, Tests)
	self.ctx = ctx
	self.items = nil :: { any }?
	self.loading = false
	self.form = { name = "", key = "", control = "", test = "", metric = "d1_retention" }
	self.created = nil :: any
	self.problem = nil :: string?
	self.busy = false
	-- "<id>:start" or "<id>:stop" while the person is asked to confirm.
	self.confirming = nil :: string?
	-- The test whose results are open, and the results by test id.
	self.opened = nil :: string?
	self.results = {} :: { [string]: any }
	self.loadingResults = nil :: string?
	return self
end

function Tests:load()
	if self.loading then
		return
	end
	self.loading = true
	local response = self.ctx.api():request("GET", "/studio/experiments")
	self.loading = false
	self.items = if response.ok then response.body.items else {}
	self.problem = if response.ok then nil else response.message
	self.ctx.render()
end

-- "Starting coins!" → "StartingCoins": the key the game reads the value by.
local function keyFrom(name: string): string
	local parts = {}
	for word in string.gmatch(name, "%w+") do
		table.insert(parts, string.upper(string.sub(word, 1, 1)) .. string.sub(word, 2))
	end
	local key = table.concat(parts)
	if not string.match(key, "^%a") then
		key = "Test" .. key
	end
	return string.sub(key, 1, 64)
end

local function valueFrom(text: string): any
	local trimmed = string.match(text, "^%s*(.-)%s*$") or ""
	if trimmed == "true" then
		return true
	elseif trimmed == "false" then
		return false
	end
	return tonumber(trimmed) or trimmed
end

local function luaValue(value: any): string
	if type(value) == "string" then
		return string.format("%q", value)
	end
	return tostring(value)
end

-- Drafts a test of one value. Used by the form and by the assistant. Returns the draft or why not.
function Tests:draft(input: { name: string, key: string?, control: string, test: string, metric: string? }): (any, string?)
	local key = if input.key and input.key ~= "" then input.key else keyFrom(input.name)
	if #input.name < 3 or #key < 2 or input.control == "" or input.test == "" then
		return nil, "Give the test a name and both values."
	end
	local control, test = valueFrom(input.control), valueFrom(input.test)
	local response = self.ctx.api():request("POST", "/studio/experiments", {
		key = key,
		name = string.sub(input.name, 1, 100),
		primaryMetric = input.metric or "d1_retention",
		variants = {
			{ key = "control", name = "Control", isControl = true, allocation = 50, value = control },
			{ key = "test", name = "Test", isControl = false, allocation = 50, value = test },
		},
	})
	if not response.ok then
		return nil, response.message
	end
	return {
		experiment = response.body.experiment,
		dashboardUrl = response.body.dashboardUrl,
		snippet = "local ShipLua = require(game:GetService(\"ServerScriptService\"):WaitForChild(\"ShipLua\"))\n"
			.. "-- Each player keeps one variant; \"control\" is also the answer when the test is off.\n"
			.. "local variant = ShipLua:GetVariant(player, \""
			.. key
			.. "\", \"control\")\nlocal value = if variant == \"test\" then "
			.. luaValue(test)
			.. " else "
			.. luaValue(control),
	}, nil
end

function Tests:create()
	self.busy = true
	self.problem = nil
	self.ctx.render()
	local created, problem = self:draft(self.form)
	self.busy = false
	if not created then
		self.problem = problem
		self.ctx.render()
		return
	end
	self.created = created
	self.form = { name = "", key = "", control = "", test = "", metric = "d1_retention" }
	self.items = nil
	self.ctx.render()
end

function Tests:loadResults(id: string)
	if self.loadingResults == id then
		return
	end
	self.loadingResults = id
	local response = self.ctx.api():request("GET", "/studio/experiments/" .. id .. "/results")
	if response.ok then
		self.results[id] = response.body
	else
		self.problem = response.message
		self.opened = nil
	end
	self.loadingResults = nil
	self.ctx.render()
end

-- Start or stop a test. Only called from a button the person pressed twice.
function Tests:transition(id: string, action: string)
	self.busy = true
	self.problem = nil
	self.ctx.render()
	local response = self.ctx.api():request("POST", "/studio/experiments/" .. id .. "/transition", { action = action })
	self.busy = false
	self.confirming = nil
	if not response.ok then
		self.problem = response.message
	end
	self.items = nil
	self.results[id] = nil
	self.ctx.render()
end

local function percent(value: number): string
	return string.format("%+.1f%%", value * 100)
end

local function pText(p: number): string
	return if p < 0.001 then "p < 0.001" else string.format("p = %.3f", p)
end

-- The verdict, then one line per variant: players, change against control and its p-value.
function Tests:renderResults(card: Instance, results: any)
	Ui.text(card, results.summary, { size = 12 })
	-- Below the minimum players per variant the API says not to compare yet, so neither do we.
	local tooEarly = results.verdict == "collecting" or results.verdict == "not_enough_data"
	for _, variant in results.variants do
		local line = variant.name .. " · " .. tostring(variant.exposed) .. " players"
		if variant.isControl then
			line ..= " · control"
		elseif tooEarly then
			line ..= " · too few players to compare yet"
		elseif variant.lift ~= nil and variant.pValue ~= nil then
			local significant = variant.pValue < 0.05
			line ..= " · " .. percent(variant.lift) .. " · " .. pText(variant.pValue)
			line ..= if significant then " · significant" else " · not significant yet"
		else
			line ..= " · not enough data yet"
		end
		Ui.text(card, line, { size = 12, dim = true, mono = true })
	end
	if results.srm and results.srm.mismatch then
		Ui.notice(card, "warning", "Players are not splitting as planned, so these numbers may be off. Check the test on the website.")
	end
	for _, caveat in results.caveats or {} do
		Ui.text(card, caveat, { size = 11, dim = true })
	end
end

local CONFIRM = {
	start = "Start this test? Live players will start getting the test value.",
	stop = "Stop this test? Players stop getting the test value and the results stay.",
}

function Tests:renderItem(body: Instance, item: any)
	local card = Ui.card(body)
	Ui.text(card, item.name, { bold = true, size = 13 })
	Ui.text(card, string.lower(item.status) .. " · " .. item.key, { size = 12, dim = true, mono = true })
	local action = if item.status == "DRAFT" or item.status == "SCHEDULED"
		then "start"
		elseif item.status == "RUNNING" then "stop"
		else nil
	local pending = action and self.confirming == item.id .. ":" .. action
	if pending and action then
		Ui.notice(card, "warning", CONFIRM[action])
		local row = Ui.row(card)
		Ui.button(row, if action == "start" then "Yes, start it" else "Yes, stop it", function()
			task.spawn(function()
				self:transition(item.id, action)
			end)
		end, { primary = action == "start", danger = action == "stop" })
		Ui.button(row, "Cancel", function()
			self.confirming = nil
			self.ctx.render()
		end)
		return
	end
	local row = Ui.row(card)
	if action and not self.busy then
		Ui.button(row, if action == "start" then "Start test" else "Stop test", function()
			self.confirming = item.id .. ":" .. action
			self.ctx.render()
		end, { danger = action == "stop" })
	end
	if item.status ~= "DRAFT" then
		local open = self.opened == item.id
		Ui.button(row, if open then "Hide results" else "Results", function()
			self.opened = if open then nil else item.id
			if not open then
				self.results[item.id] = nil
			end
			self.ctx.render()
		end)
		if open then
			local results = self.results[item.id]
			if results then
				self:renderResults(card, results)
			else
				Ui.progress(card, "Loading results…")
				task.defer(function()
					self:loadResults(item.id)
				end)
			end
		end
	end
end

function Tests:render(body: Instance)
	Ui.section(body, "A/B tests", "Try two values with real players and keep the one that works.")
	if self.problem then
		Ui.notice(body, "error", self.problem)
	end
	if self.created then
		local card = Ui.card(body, Ui.C.ok)
		Ui.text(card, "Drafted: " .. tostring(self.created.experiment.name), { bold = true })
		Ui.text(card, "Read the value where the game uses it (server script):", { size = 12, dim = true })
		local box = Ui.copyable(card, self.created.snippet, true)
		box.MultiLine = true
		box.TextWrapped = true
		box.TextSize = 12
		box.AutomaticSize = Enum.AutomaticSize.Y
		Ui.text(card, "Once the line is in and published, start it below or on the website:", { size = 12, dim = true })
		Ui.copyable(card, tostring(self.created.dashboardUrl))
	end

	local form = self.form
	local card = Ui.card(body)
	Ui.text(card, "New test", { bold = true })
	local name = Ui.input(card, "What are you testing? e.g. Starting coins")
	name.Text = form.name
	name.FocusLost:Connect(function()
		form.name = string.sub(name.Text, 1, 100)
	end)
	local row = Ui.row(card)
	local control = Ui.input(row, "Today's value, e.g. 100")
	control.Size = UDim2.new(0.5, -3, 0, 28)
	control.Text = form.control
	control.FocusLost:Connect(function()
		form.control = control.Text
	end)
	local test = Ui.input(row, "Value to try, e.g. 250")
	test.Size = UDim2.new(0.5, -3, 0, 28)
	test.Text = form.test
	test.FocusLost:Connect(function()
		form.test = test.Text
	end)
	Ui.text(card, "What should get better?", { size = 12, dim = true })
	Ui.choice(card, METRICS :: any, form.metric, function(id)
		form.metric = id
		self.ctx.render()
	end)
	Ui.button(card, if self.busy then "Drafting…" else "Draft the test", function()
		task.spawn(function()
			self:create()
		end)
	end, { primary = true })

	if self.items == nil then
		if not self.loading then
			task.defer(function()
				self:load()
			end)
		end
		Ui.progress(body, "Loading tests…")
		return
	end
	if #self.items > 0 then
		Ui.section(body, "Tests in this game")
		for _, item in self.items do
			self:renderItem(body, item)
		end
	end
end

return Tests
