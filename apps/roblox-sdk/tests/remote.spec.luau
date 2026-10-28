local T = require("./harness")
local Fakes = require("./fakes")
local Remote = require("../src/shipLua/Remote")

local describe, it, expect = T.describe, T.it, T.expect

local function setup(answer: (payload: any) -> (number, any))
	local scheduler = Fakes.scheduler()
	local present: { string } = {}
	local requests = {}
	local exposures = {}
	local remote = Remote.new({
		post = function(path, payload)
			table.insert(requests, { path = path, payload = payload })
			return answer(payload)
		end,
		build = "1.2.0",
		userIdOf = function(player)
			return if player.UserId > 0 then tostring(player.UserId) else nil
		end,
		presentUserIds = function()
			return present
		end,
		trackExposure = function(userId, key, variant)
			table.insert(exposures, { userId, key, variant })
		end,
		delay = scheduler.delay,
		log = function() end,
	})
	local function join(userId: number)
		table.insert(present, tostring(userId))
		local player = Fakes.player(userId)
		remote:playerAdded(player)
		return player
	end
	return remote, join, scheduler, requests, exposures, present
end

local function result(version: string, userIds: { string })
	local players = {}
	for _, userId in userIds do
		players[userId] = { configs = { coins = 50 }, experiments = { shop_layout = "b" } }
	end
	return 200, { version = version, refreshSeconds = 5, defaults = { coins = 10, music = true }, players = players }
end

describe("Remote", function()
	it("resolves joining players in one debounced batch of at most 50", function()
		local remote, join, scheduler, requests = setup(function(payload)
			return result("v1", payload.userIds)
		end)
		for userId = 1, 60 do
			join(userId)
		end
		expect(scheduler.count()).toBe(1)
		scheduler.runAll()
		expect(#requests).toBe(2)
		expect(requests[1].path).toBe("/v1/ingest/resolve")
		expect(#requests[1].payload.userIds).toBe(50)
		expect(#requests[2].payload.userIds).toBe(10)
		expect(requests[1].payload.build).toBe("1.2.0")
		expect(remote.refreshSeconds).toBe(Remote.MIN_REFRESH)
	end)

	it("returns player values, then defaults, then the fallback", function()
		local remote, join, scheduler = setup(function(payload)
			return result("v1", payload.userIds)
		end)
		local player = join(1)
		expect(remote:get(player, "coins", 0)).toBe(0) -- nothing resolved yet: the game's fallback
		scheduler.runAll()
		expect(remote:isReady(player)).toBe(true)
		expect(remote:get(player, "coins", 0)).toBe(50)
		expect(remote:get(player, "music", false)).toBe(true)
		expect(remote:get(player, "missing", "x")).toBe("x")
	end)

	it("logs an exposure once per player and experiment", function()
		local remote, join, scheduler, _, exposures = setup(function(payload)
			return result("v1", payload.userIds)
		end)
		local player = join(1)
		scheduler.runAll()
		expect(remote:variant(player, "shop_layout")).toBe("b")
		expect(remote:variant(player, "shop_layout")).toBe("b")
		expect(remote:variant(player, "other")).toBeNil()
		expect(#exposures).toBe(1)
		expect(exposures[1][2]).toBe("shop_layout")
		expect(exposures[1][3]).toBe("b")
	end)

	it("falls back to defaults when the request fails", function()
		local remote, join, scheduler = setup(function()
			return 503, nil
		end)
		local player = join(1)
		scheduler.runAll()
		expect(remote:isReady(player)).toBe(true)
		expect(remote:get(player, "coins", 7)).toBe(7)
		expect(remote:variant(player, "shop_layout")).toBeNil()
	end)

	it("re-resolves everyone only when the version changes", function()
		local version = "v1"
		local remote, join, scheduler, requests = setup(function(payload)
			return result(version, payload.userIds)
		end)
		join(1)
		join(2)
		scheduler.runAll()
		expect(#requests).toBe(1)
		remote:refresh()
		expect(#requests).toBe(2) -- probe only
		version = "v2"
		remote:refresh()
		expect(#requests).toBe(4) -- probe, then the other player
		expect(remote.version).toBe("v2")
	end)

	it("forgets players who leave", function()
		local remote, join, scheduler, _, _, present = setup(function(payload)
			return result("v1", payload.userIds)
		end)
		local player = join(1)
		scheduler.runAll()
		table.clear(present)
		remote:playerRemoved(player)
		expect(remote:isReady(player)).toBe(false)
		expect(remote:get(player, "coins", 0)).toBe(10)
	end)
end)

return nil
