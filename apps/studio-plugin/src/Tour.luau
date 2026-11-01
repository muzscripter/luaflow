-- The short first-run tour: a few slides with Next and Skip, shown once and replayable from the
-- panel. The text matches the dashboard tour (ONBOARDING_TOUR in the contracts package); a test
-- keeps them equal.
local Ui = require(script.Parent.Ui)

local Tour = {}
Tour.__index = Tour

local SETTING_SEEN = "ShipLuaTourSeen"
local VERSION = 2

Tour.SLIDES = {
	{ title = "Connect your game", body = "Sign in from the shipLua plugin in Studio with a short code, and the game you have open is added to your studio." },
	{ title = "Set up the SDK", body = "The SDK sends what players do to shipLua. The plugin adds it for you after you approve; add your ingest key and events start arriving." },
	{ title = "Connect your AI", body = "Two ways: your own AI tool (Codex, Claude Code, Cursor) on its own plan, or the shipLua assistant with your own Anthropic key on any plan, or shipLua credits from Pro up. Nothing in your game changes until you approve." },
	{ title = "Funnels", body = "See where new players drop off: joins, does the main thing, gets a reward, buys, comes back the next day. shipLua proposes the steps and adds the tracking code after you approve." },
	{ title = "A/B tests", body = "Try two values with real players, like starting coins, and keep the one that works. Tests stay drafts until you start them." },
}

function Tour.new(plugin: Plugin, render: () -> ())
	local self = setmetatable({}, Tour)
	self.plugin = plugin
	self.render = render
	self.index = 1
	self.open = plugin:GetSetting(SETTING_SEEN) ~= VERSION
	return self
end

function Tour:start()
	self.index = 1
	self.open = true
	self.render()
end

function Tour:close()
	self.open = false
	self.plugin:SetSetting(SETTING_SEEN, VERSION)
	self.render()
end

function Tour:draw(body: Instance)
	local slide = Tour.SLIDES[self.index]
	local last = self.index == #Tour.SLIDES
	local card = Ui.card(body, Ui.C.brand)
	Ui.text(card, "Welcome to shipLua · " .. self.index .. " of " .. #Tour.SLIDES, { size = 11, color = Ui.C.accent })
	Ui.text(card, slide.title, { bold = true, size = 16 })
	Ui.text(card, slide.body, { size = 13, dim = true })
	local actions = Ui.row(card)
	Ui.button(actions, if last then "Get started" else "Next", function()
		if last then
			self:close()
		else
			self.index += 1
			self.render()
		end
	end, { primary = true, width = 100 })
	if not last then
		Ui.button(actions, "Skip", function()
			self:close()
		end, { width = 70 })
	end
end

return Tour
