local fs = require("@lune/fs")
local serde = require("@lune/serde")
local T = require("./harness")
local Events = require("../src/ShipLua/Events")

local describe, it, expect = T.describe, T.it, T.expect

local function fixture(name: string): any
	return serde.decode("json", fs.readFile("tests/fixtures/" .. name))
end

local function recorder()
	local queued = {}
	local rejected = {}
	local counter = 0
	local tracker = Events.new({
		enqueue = function(event)
			table.insert(queued, event)
		end,
		userIdOf = function(player)
			if type(player) == "number" and player > 0 then
				return tostring(player), nil
			end
			return nil, "not a player"
		end,
		sessionIdOf = function(userId)
			return "session-" .. userId
		end,
		guid = function()
			counter += 1
			return "00000000-0000-0000-0000-" .. string.format("%012d", counter)
		end,
		nowMs = function()
			return 1761562800123
		end,
		reject = function(reason)
			table.insert(rejected, reason)
		end,
	})
	return tracker, queued, rejected
end

describe("Events.checkName (parity with EventNameSchema)", function()
	local names = fixture("event-names.json")
	for _, name in names.valid do
		it(`accepts {string.format("%q", name)}`, function()
			expect(Events.checkName(name)).toBeNil()
		end)
	end
	for _, name in names.invalid do
		it(`refuses {string.format("%q", name)}`, function()
			expect(Events.checkName(name) ~= nil).toBe(true)
		end)
	end
	it("refuses non-strings", function()
		expect(Events.checkName(12) ~= nil).toBe(true)
		expect(Events.checkName(nil) ~= nil).toBe(true)
	end)
end)

describe("Events.checkProperties (parity with EventPropertiesSchema)", function()
	local properties = fixture("event-properties.json")
	for index, bag in properties.valid do
		it(`accepts valid bag #{index}`, function()
			expect(Events.checkProperties(bag)).toBeNil()
		end)
	end
	for index, bag in properties.invalid do
		it(`refuses invalid bag #{index}`, function()
			expect(Events.checkProperties(bag) ~= nil).toBe(true)
		end)
	end
	it("refuses non-finite numbers", function()
		expect(Events.checkProperties({ x = 0 / 0 }) ~= nil).toBe(true)
		expect(Events.checkProperties({ x = math.huge }) ~= nil).toBe(true)
	end)
end)

describe("Events.trimText", function()
	it("keeps short text and cuts long text on a character boundary", function()
		expect(Events.trimText("abc", 5)).toBe("abc")
		expect(Events.trimText("ééé", 2)).toBe("éé")
		expect(Events.trimText(string.rep("a", 300), 200)).toBe(string.rep("a", 200))
	end)
	it("replaces invalid UTF-8", function()
		expect(Events.trimText("a\255b", 10)).toBe("a?b")
	end)
end)

describe("Tracker", function()
	it("builds a design event with the wire fields", function()
		local tracker, queued = recorder()
		expect(tracker:design(42, "Quest:Complete:Dragon", 3, { level = 2 })).toBe(true)
		local event = queued[1]
		expect(event.category).toBe("design")
		expect(event.name).toBe("Quest:Complete:Dragon")
		expect(event.userId).toBe("42")
		expect(event.sessionId).toBe("session-42")
		expect(event.value).toBe(3)
		expect(event.ts).toBe(1761562800123)
		expect(event.properties.level).toBe(2)
		expect(#event.id >= 8).toBe(true)
	end)

	it("allows design events without a player", function()
		local tracker, queued = recorder()
		expect(tracker:design(nil, "Server:Boot")).toBe(true)
		expect(queued[1].userId).toBeNil()
		expect(queued[1].sessionId).toBeNil()
	end)

	it("drops empty property bags", function()
		local tracker, queued = recorder()
		tracker:design(nil, "A", nil, {})
		expect(queued[1].properties).toBeNil()
	end)

	it("rejects bad names, values and players without queueing", function()
		local tracker, queued, rejected = recorder()
		expect(tracker:design(1, "Bad/Name")).toBe(false)
		expect(tracker:design(1, "Good", 0 / 0)).toBe(false)
		expect(tracker:design(-1, "Good")).toBe(false)
		expect(#queued).toBe(0)
		expect(#rejected).toBe(3)
	end)

	it("names progression events Status:Level...", function()
		local tracker, queued = recorder()
		expect(tracker:progression(7, "Complete", "World1", "Level3", nil, 1200)).toBe(true)
		expect(queued[1].name).toBe("Complete:World1:Level3")
		expect(queued[1].value).toBe(1200)
		expect(tracker:progression(7, "Finish", "World1")).toBe(false)
		expect(tracker:progression(7, "Start", "World1", nil, "Level3")).toBe(false)
		expect(tracker:progression(nil :: any, "Start", "World1")).toBe(false)
	end)

	it("names resource events Flow:Currency:ItemType:ItemId", function()
		local tracker, queued = recorder()
		expect(tracker:resource(7, "Source", "Coins", 100, "Reward", "DailyLogin")).toBe(true)
		expect(queued[1].name).toBe("Source:Coins:Reward:DailyLogin")
		expect(queued[1].currency).toBe("Coins")
		expect(queued[1].value).toBe(100)
		expect(tracker:resource(7, "Gain", "Coins", 100, "Reward", "DailyLogin")).toBe(false)
		expect(tracker:resource(7, "Sink", "Coins", 0, "Shop", "Sword")).toBe(false)
	end)

	it("tracks purchases in Robux and keeps a given id", function()
		local tracker, queued = recorder()
		expect(tracker:purchase(7, "DeveloperProduct", "555", 25, nil, "dp-abc123")).toBe(true)
		expect(queued[1].name).toBe("DeveloperProduct:555")
		expect(queued[1].currency).toBe("Robux")
		expect(queued[1].id).toBe("dp-abc123")
	end)

	it("puts the trimmed error message in properties", function()
		local tracker, queued = recorder()
		tracker:error(nil, "Shop:Checkout", string.rep("x", 250))
		expect(#queued[1].properties.message).toBe(200)
	end)

	it("tracks funnel steps with the step number as value", function()
		local tracker, queued = recorder()
		expect(tracker:funnel(7, "Onboarding", 2, "PickClass")).toBe(true)
		expect(queued[1].name).toBe("Onboarding:PickClass")
		expect(queued[1].value).toBe(2)
		expect(tracker:funnel(7, "Onboarding", 0, "PickClass")).toBe(false)
	end)

	it("logs exposures with the experiment key as name", function()
		local tracker, queued = recorder()
		tracker:exposure(7, "shop_layout", "b")
		expect(queued[1].category).toBe("exposure")
		expect(queued[1].name).toBe("shop_layout")
		expect(queued[1].properties.variant).toBe("b")
	end)

	it("sends whole seconds on session_end", function()
		local tracker, queued = recorder()
		tracker:sessionEnd(7, 61.9)
		expect(queued[1].category).toBe("session_end")
		expect(queued[1].value).toBe(61)
	end)
end)

return nil
