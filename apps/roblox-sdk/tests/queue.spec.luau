local T = require("./harness")
local Queue = require("../src/ShipLua/Queue")

local describe, it, expect = T.describe, T.it, T.expect

local function event(category: string, n: number)
	return { category = category, n = n }
end

describe("Queue", function()
	it("takes the oldest events first", function()
		local queue = Queue.new(10)
		for n = 1, 5 do
			queue:push(event("design", n))
		end
		local taken = queue:take(3)
		expect(#taken).toBe(3)
		expect(taken[1].n).toBe(1)
		expect(queue:size()).toBe(2)
	end)

	it("drops the oldest low-priority event when full", function()
		local queue = Queue.new(3)
		queue:push(event("session_start", 1))
		queue:push(event("design", 2))
		queue:push(event("design", 3))
		expect(queue:push(event("purchase", 4))).toBe(true)
		expect(queue.dropped).toBe(1)
		local left = queue:take(10)
		expect(left[1].n).toBe(1)
		expect(left[2].n).toBe(3)
		expect(left[3].n).toBe(4)
	end)

	it("never drops high-priority events for new ones", function()
		local queue = Queue.new(2)
		queue:push(event("session_start", 1))
		queue:push(event("purchase", 2))
		expect(queue:push(event("design", 3))).toBe(false)
		expect(queue:push(event("exposure", 4))).toBe(false)
		expect(queue.dropped).toBe(2)
		expect(queue:size()).toBe(2)
	end)

	it("puts events back at the front in order and stays bounded", function()
		local queue = Queue.new(4)
		queue:push(event("design", 3))
		queue:push(event("design", 4))
		queue:putBack({ event("session_start", 1), event("design", 2) })
		local all = queue:take(10)
		expect(all[1].n).toBe(1)
		expect(all[4].n).toBe(4)

		queue:push(event("design", 5))
		queue:push(event("design", 6))
		queue:putBack({ event("purchase", 1), event("design", 2), event("design", 3) })
		expect(queue:size()).toBe(4)
		local kept = queue:take(10)
		expect(kept[1].n).toBe(1)
		expect(kept[1].category).toBe("purchase")
	end)
end)

return nil
