local T = require("./harness")
local Fakes = require("./fakes")
local Session = require("../src/ShipLua/Session")

local describe, it, expect = T.describe, T.it, T.expect

local function setup()
	local players = Fakes.players()
	local scheduler = Fakes.scheduler()
	local clock = { now = 10 }
	local log = {}
	local guids = 0
	local session = Session.new({
		players = players,
		userIdOf = function(player)
			return if player.UserId > 0 then tostring(player.UserId) else nil
		end,
		onStart = function(player)
			table.insert(log, { "start", player.UserId })
		end,
		onEnd = function(player, seconds)
			table.insert(log, { "end", player.UserId, seconds })
		end,
		guid = function()
			guids += 1
			return "guid-" .. guids
		end,
		now = function()
			return clock.now
		end,
		countryOf = function(player)
			return if player.UserId == 1 then "DE" else "XX"
		end,
		spawn = scheduler.spawn,
		delay = scheduler.delay,
	})
	return session, players, clock, log, scheduler
end

describe("Session", function()
	it("starts sessions for players already in the server and new ones", function()
		local session, players, _, log = setup()
		players.join(Fakes.player(1))
		session:bind()
		players.join(Fakes.player(2))
		expect(#log).toBe(2)
		expect(session:sessionIdOf("1")).toBe("guid-1")
		expect(session:sessionIdOf("2")).toBe("guid-2")
	end)

	it("ends a session with the seconds played and keeps the id until then", function()
		local session, players, clock, log = setup()
		session:bind()
		local player = Fakes.player(1)
		players.join(player)
		clock.now += 95
		players.leave(player)
		expect(log[2][1]).toBe("end")
		expect(log[2][3]).toBe(95)
		expect(session:sessionIdOf("1")).toBeNil()
	end)

	it("keeps the context for a while after leaving, then forgets it", function()
		local session, players, _, _, scheduler = setup()
		session:bind()
		local player = Fakes.player(1)
		players.join(player)
		expect(session:contextOf("1").country).toBe("DE")
		players.leave(player)
		expect(session:contextOf("1") ~= nil).toBe(true)
		scheduler.runAll()
		expect(session:contextOf("1")).toBeNil()
	end)

	it("ignores unknown countries and Studio test players", function()
		local session, players, _, log = setup()
		session:bind()
		players.join(Fakes.player(2))
		players.join(Fakes.player(-1))
		expect(session:contextOf("2").country).toBeNil()
		expect(session:contextOf("2").platform).toBe("unknown")
		expect(#log).toBe(1)
	end)

	it("finishes every open session on shutdown, once", function()
		local session, players, _, log = setup()
		session:bind()
		players.join(Fakes.player(1))
		players.join(Fakes.player(2))
		session:finishAll()
		session:finishAll()
		expect(#log).toBe(4)
	end)

	it("validates SetPlayerContext", function()
		local session, players = setup()
		session:bind()
		local player = Fakes.player(1)
		players.join(player)
		expect(session:setContext(player, { platform = "mobile" })).toBeNil()
		expect(session:contextOf("1").platform).toBe("mobile")
		expect(session:setContext(player, { platform = "phone" }) ~= nil).toBe(true)
		expect(session:setContext(player, { device = "x" }) ~= nil).toBe(true)
		expect(session:setContext(player, { country = "usa" }) ~= nil).toBe(true)
		expect(session:setContext(Fakes.player(-5), { platform = "vr" }) ~= nil).toBe(true)
	end)
end)

return nil
