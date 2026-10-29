-- A/B tests from Studio: draft a test of one value (starting coins, a price, a difficulty) and
-- get the line that reads it in game. Drafts wait on the website, where a person with release
-- rights starts them, since starting one changes what live players get.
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

function Tests:render(body: Instance)
	Ui.section(body, "A/B tests", "Try two values with real players and keep the one that works. Tests start on the website.")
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
		Ui.text(card, "Start it on the website when the line is in and published:", { size = 12, dim = true })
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
			local row2 = Ui.card(body)
			Ui.text(row2, item.name, { bold = true, size = 13 })
			Ui.text(row2, string.lower(item.status) .. " · " .. item.key, { size = 12, dim = true, mono = true })
		end
	end
end

return Tests
