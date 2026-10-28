local fs = require("@lune/fs")
local serde = require("@lune/serde")
local T = require("./harness")
local Events = require("../src/shipLua/Events")
local Feedback = require("../src/shipLua/Feedback")
local Transport = require("../src/shipLua/Transport")

local describe, it, expect = T.describe, T.it, T.expect

local function inbox()
	local queued = {}
	local clock = 100
	local counter = 0
	local box = Feedback.new({
		enqueue = function(item)
			table.insert(queued, item)
		end,
		userIdOf = function(player)
			if type(player) == "number" and player > 0 then
				return tostring(player), nil
			end
			return nil, "expected a Player or a UserId"
		end,
		sessionIdOf = function(userId)
			return "session-" .. userId
		end,
		scrub = function(text)
			return (string.gsub(text, "Builderman", "<player>"))
		end,
		guid = function()
			counter += 1
			return "feedback-" .. counter
		end,
		nowMs = function()
			return 1761562800123
		end,
		clock = function()
			return clock
		end,
		checkProperties = Events.checkProperties,
		trimText = Events.trimText,
	})
	return box, queued, function(seconds: number)
		clock += seconds
	end
end

describe("Feedback.checkCategory (parity with FeedbackCategorySchema)", function()
	local categories = serde.decode("json", fs.readFile("tests/fixtures/feedback-categories.json"))
	for _, category in categories.valid do
		it(`accepts {string.format("%q", category)}`, function()
			expect(Feedback.checkCategory(category)).toBeNil()
		end)
	end
	for _, category in categories.invalid do
		it(`refuses {string.format("%q", category)}`, function()
			expect(Feedback.checkCategory(category) ~= nil).toBe(true)
		end)
	end
end)

describe("Inbox.submit", function()
	it("queues a note with category, rating and session", function()
		local box, queued = inbox()
		local ok, reason = box:submit(555, "  The shop is broken  ", { Category = "Bug", Rating = 2 })
		expect(ok).toBe(true)
		expect(reason).toBeNil()
		expect(queued).toEqual({
			{
				id = "feedback-1",
				ts = 1761562800123,
				userId = "555",
				sessionId = "session-555",
				category = "Bug",
				rating = 2,
				text = "The shop is broken",
			},
		})
	end)

	it("uses General when no category is given and replaces player names", function()
		local box, queued = inbox()
		expect((box:submit(555, "Builderman is great"))).toBe(true)
		expect(queued[1].category).toBe("General")
		expect(queued[1].text).toBe("<player> is great")
	end)

	it("refuses empty text, bad ratings and test players", function()
		local box, queued = inbox()
		expect((box:submit(555, "   "))).toBe(false)
		expect((box:submit(555, "ok", { Rating = 6 }))).toBe(false)
		expect((box:submit(555, "ok", { Rating = 2.5 }))).toBe(false)
		expect((box:submit(555, "ok", { Category = "Bug!" }))).toBe(false)
		expect((box:submit(-1, "ok"))).toBe(false)
		expect(#queued).toBe(0)
	end)

	it("cuts long text to 1000 characters", function()
		local box, queued = inbox()
		box:submit(555, string.rep("é", 1200))
		expect(utf8.len(queued[1].text)).toBe(1000)
	end)

	it("spaces one player's notes and caps them per session", function()
		local box, queued, advance = inbox()
		expect((box:submit(555, "one"))).toBe(true)
		expect((box:submit(555, "two"))).toBe(false)
		expect((box:submit(777, "another player"))).toBe(true)
		for _ = 1, 4 do
			advance(31)
			expect((box:submit(555, "again"))).toBe(true)
		end
		advance(31)
		expect((box:submit(555, "sixth"))).toBe(false)
		box:forget("555")
		expect((box:submit(555, "after rejoining"))).toBe(true)
		expect(#queued).toBe(7)
	end)
end)

describe("Transport.encodeBatch with feedback", function()
	it("puts at most 20 feedback items in one batch", function()
		local items = {}
		for index = 1, 30 do
			table.insert(items, { kind = "feedback", category = "feedback", item = { id = tostring(index) } })
		end
		local _, count = Transport.encodeBatch(function(slice)
			return slice
		end, items, function(value)
			return serde.encode("json", value)
		end, Transport.MAX_BYTES)
		expect(count).toBe(20)
	end)
end)
