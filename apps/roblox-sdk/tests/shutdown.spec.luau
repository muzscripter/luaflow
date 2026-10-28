local T = require("./harness")
local Shutdown = require("../src/ShipLua/Shutdown")

local describe, it, expect = T.describe, T.it, T.expect

describe("Shutdown.run", function()
	it("ends sessions, then sends until the queue is empty", function()
		local queued = 450
		local finished = false
		local left = Shutdown.run({
			now = function()
				return 0
			end,
			wait = function() end,
			finishSessions = function()
				finished = true
				queued += 2
			end,
			flush = function()
				queued = math.max(0, queued - 200)
				return "sent"
			end,
			queueSize = function()
				return queued
			end,
			budgetSeconds = 15,
		})
		expect(finished).toBe(true)
		expect(left).toBe(0)
	end)

	it("stops at the time budget, capped at 20 s", function()
		local clock = 0
		local attempts = 0
		local left = Shutdown.run({
			now = function()
				return clock
			end,
			wait = function(seconds)
				clock += seconds
			end,
			finishSessions = function() end,
			flush = function()
				attempts += 1
				return "retry"
			end,
			queueSize = function()
				return 10
			end,
			budgetSeconds = 60,
		})
		expect(left).toBe(10)
		expect(clock).toBe(20)
		expect(attempts).toBe(20)
	end)
end)

return nil
