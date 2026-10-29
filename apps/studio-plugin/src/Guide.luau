-- The guided setup for the open game: connect it, check the plan, the SDK, funnels, a first A/B
-- test. Each step says in one sentence what happens; nothing changes until the owner approves.
local Ui = require(script.Parent.Ui)

local Guide = {}
Guide.__index = Guide

export type Context = {
	api: () -> any,
	render: () -> (),
	-- Opens the flow for a step: "funnels" (SDK first, then funnels) or "tests".
	open: (target: string) -> (),
}

function Guide.new(ctx: Context)
	local self = setmetatable({}, Guide)
	self.ctx = ctx
	self.data = nil :: any
	self.loading = false
	self.problem = nil :: string?
	return self
end

-- The guide from shipLua, for the panel and for AI tools.
function Guide:fetch(): (any, string?)
	local universe = if game.GameId > 0 then "?universeId=" .. game.GameId else ""
	local response = self.ctx.api():request("GET", "/studio/setup-guide" .. universe)
	if not response.ok then
		return nil, response.message
	end
	return response.body, nil
end

function Guide:load()
	if self.loading then
		return
	end
	self.loading = true
	local data, problem = self:fetch()
	self.loading = false
	self.data = data
	self.problem = problem
	self.ctx.render()
end

local MARKS = { done = "✓", todo = "→", blocked = "·" }

function Guide:render(body: Instance)
	if self.data == nil then
		if not self.loading and not self.problem then
			task.defer(function()
				self:load()
			end)
		end
		if self.problem then
			Ui.notice(body, "error", self.problem)
		end
		return
	end
	local card = Ui.card(body, if self.data.current then Ui.C.brand else Ui.C.ok)
	Ui.text(card, if self.data.current then "Set up shipLua in this game" else "shipLua is set up in this game", { bold = true })
	for index, step in self.data.steps do
		local current = step.key == self.data.current
		if step.status == "blocked" and (step.key == "plan" or string.find(string.lower(step.sentence or ""), "upgrade", 1, true)) then
			Ui.upgrade(card)
		end
		Ui.text(card, (MARKS[step.status] or "·") .. " " .. index .. ". " .. step.title, {
			size = 13,
			bold = current,
			color = if step.status == "done" then Ui.C.ok elseif current then nil else Ui.C.fg3,
		})
		if current then
			Ui.text(card, step.say, { size = 12, dim = true })
			if step.key == "sdk" or step.key == "funnels" then
				Ui.button(card, if step.key == "sdk" then "Start with the SDK" else "Set up funnels", function()
					self.ctx.open("funnels")
				end, { primary = true })
			elseif step.key == "ab_tests" then
				Ui.button(card, "Draft an A/B test", function()
					self.ctx.open("tests")
				end, { primary = true })
			end
		end
	end
	Ui.button(card, "Check again", function()
		self.data = nil
		self.ctx.render()
	end)
end

return Guide
