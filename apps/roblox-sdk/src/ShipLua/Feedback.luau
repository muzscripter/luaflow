--!strict
-- Player feedback from the game's own UI: checks it with the same rules as the ingest API
-- (IngestFeedbackSchema in @luaflow/contracts), spaces one player's submissions, and queues it
-- for the next batch. Pure Luau: Roblox access and the shared Events checks come in through deps.

local Feedback = {}

type Properties = { [string]: string | number | boolean }

Feedback.MAX_TEXT = 1000
Feedback.MAX_CATEGORY = 40
Feedback.DEFAULT_CATEGORY = "General"
-- One player can send one note every 30 seconds and 5 per server session; the API also caps
-- each player at 10 a day.
Feedback.COOLDOWN_SECONDS = 30
Feedback.PER_SESSION = 5

export type Options = {
	Category: string?,
	Rating: number?,
	Properties: Properties?,
}

-- What goes on the wire, inside the batch's `feedback` list.
export type Item = {
	id: string,
	ts: number,
	userId: string,
	sessionId: string?,
	category: string,
	rating: number?,
	text: string,
	properties: Properties?,
}

export type Deps = {
	-- Wraps the item for the shared queue; see init.luau makeBatch.
	enqueue: (item: Item) -> (),
	userIdOf: (player: any) -> (string?, string?),
	sessionIdOf: (userId: string) -> string?,
	-- Replaces player names and ids in free text.
	scrub: (text: string) -> string,
	guid: () -> string,
	nowMs: () -> number,
	clock: () -> number,
	-- Events.checkProperties and Events.trimText.
	checkProperties: (properties: any) -> string?,
	trimText: (text: string, max: number) -> string,
}

local Inbox = {}
Inbox.__index = Inbox

export type Inbox = typeof(setmetatable(
	{} :: { deps: Deps, lastAt: { [string]: number }, sent: { [string]: number } },
	Inbox
))

-- "Bug", "Idea", "Shop" or "Level 3": letters, digits, spaces, "_", "-" or "."; 1 to 40.
-- Mirrors /^[A-Za-z0-9][A-Za-z0-9_\-. ]{0,39}$/.
function Feedback.checkCategory(category: any): string?
	if type(category) ~= "string" then
		return "Category must be a string"
	end
	if #category < 1 or #category > Feedback.MAX_CATEGORY then
		return `Category must be 1 to {Feedback.MAX_CATEGORY} characters`
	end
	if string.find(category, "^[%w]") == nil or string.find(category, "[^%w_%-%. ]") then
		return `Category may only use letters, digits, spaces, "_", "-" or ".", starting with a letter or digit: "{category}"`
	end
	return nil
end

function Feedback.checkRating(rating: any): string?
	if rating == nil then
		return nil
	end
	if type(rating) ~= "number" or rating % 1 ~= 0 or rating < 1 or rating > 5 then
		return "Rating must be a whole number from 1 to 5"
	end
	return nil
end

-- Trims surrounding space and cuts the text to 1000 characters. nil when nothing is left.
function Feedback.cleanText(text: any, trimText: (text: string, max: number) -> string): string?
	if type(text) ~= "string" then
		return nil
	end
	local trimmed = string.match(text, "^%s*(.-)%s*$") :: string
	if trimmed == "" then
		return nil
	end
	return trimText(trimmed, Feedback.MAX_TEXT)
end

function Feedback.new(deps: Deps): Inbox
	return setmetatable({ deps = deps, lastAt = {}, sent = {} }, Inbox)
end

-- Queues one note. Returns true, or false and a reason the game can show the player.
function Inbox.submit(self: Inbox, player: any, text: any, options: Options?): (boolean, string?)
	local deps = self.deps
	local userId, reason = deps.userIdOf(player)
	if userId == nil then
		return false, reason or "expected a Player"
	end
	-- Scrubbed before trimming, so the replacements cannot push it over the limit.
	local body = Feedback.cleanText(if type(text) == "string" then deps.scrub(text) else nil, deps.trimText)
	if body == nil then
		return false, "Feedback text is empty"
	end
	local opts: Options = options or {}
	if type(opts) ~= "table" then
		return false, "options must be a table"
	end
	local category = if opts.Category == nil then Feedback.DEFAULT_CATEGORY else opts.Category
	local problem = Feedback.checkCategory(category)
		or Feedback.checkRating(opts.Rating)
		or deps.checkProperties(opts.Properties)
	if problem then
		return false, problem
	end
	local now = deps.clock()
	local last = self.lastAt[userId]
	if last and now - last < Feedback.COOLDOWN_SECONDS then
		return false, "Please wait a little before sending more feedback"
	end
	if (self.sent[userId] or 0) >= Feedback.PER_SESSION then
		return false, "Thanks! You have sent the most feedback allowed for now"
	end
	local properties = opts.Properties
	if properties ~= nil and next(properties) == nil then
		properties = nil
	end
	self.lastAt[userId] = now
	self.sent[userId] = (self.sent[userId] or 0) + 1
	deps.enqueue({
		id = deps.guid(),
		ts = deps.nowMs(),
		userId = userId,
		sessionId = deps.sessionIdOf(userId),
		category = category :: string,
		rating = opts.Rating,
		text = body,
		properties = properties,
	})
	return true, nil
end

-- Forgets a player who left, so the per-session count starts again on their next visit.
function Inbox.forget(self: Inbox, userId: string)
	self.lastAt[userId] = nil
	self.sent[userId] = nil
end

return Feedback
