local serde = require("@lune/serde")
local T = require("./harness")
local Queue = require("../src/shipLua/Queue")
local Transport = require("../src/shipLua/Transport")

local describe, it, expect = T.describe, T.it, T.expect

local function setup(responses: { any })
	local clock = { now = 100 }
	local sent = {}
	local logs = {}
	local transport = Transport.new({
		request = function(method, path, body)
			table.insert(sent, { method = method, path = path, body = body })
			return table.remove(responses, 1) or { status = 200, body = "{}" }
		end,
		encode = function(value)
			return serde.encode("json", value)
		end,
		decode = function(text)
			return serde.decode("json", text)
		end,
		now = function()
			return clock.now
		end,
		random = function()
			return 0.5
		end,
		log = function(level, message)
			table.insert(logs, level .. ": " .. message)
		end,
	})
	return transport, clock, sent, logs
end

local function fill(count: number, size: number?)
	local queue = Queue.new(5000)
	for n = 1, count do
		queue:push({ id = tostring(n), category = "design", name = "E", text = string.rep("x", size or 1) })
	end
	return queue
end

local function batch(events)
	return { sdk = { name = "shiplua-roblox", version = "0.1.0" }, events = events }
end

describe("Transport.backoffSeconds", function()
	it("grows from 2 s and caps at 60 s", function()
		expect(Transport.backoffSeconds(1, 0.5)).toBe(2)
		expect(Transport.backoffSeconds(2, 0.5)).toBe(4)
		expect(Transport.backoffSeconds(5, 0.5)).toBe(32)
		expect(Transport.backoffSeconds(10, 0.5)).toBe(60)
		expect(Transport.backoffSeconds(10, 1)).toBe(60)
		expect(Transport.backoffSeconds(1, 0)).toBe(2)
		expect(Transport.backoffSeconds(3, 0)).toBe(6)
		expect(Transport.backoffSeconds(3, 1)).toBe(10)
	end)
end)

describe("Transport.flush", function()
	it("sends at most 200 events per batch", function()
		local transport, _, sent = setup({})
		local queue = fill(450)
		expect(transport:flush(queue, batch)).toBe("sent")
		local body = serde.decode("json", sent[1].body)
		expect(#body.events).toBe(200)
		expect(sent[1].path).toBe("/v1/ingest/events")
		expect(queue:size()).toBe(250)
		expect(transport.sentEvents).toBe(200)
	end)

	it("keeps each body under 256 KB", function()
		local transport, _, sent = setup({})
		local queue = fill(200, 3000)
		transport:flush(queue, batch)
		expect(#sent[1].body <= Transport.MAX_BYTES).toBe(true)
		expect(queue:size() > 0).toBe(true)
	end)

	it("limits a server to about one request every 5 s", function()
		local transport, clock, sent = setup({})
		local queue = fill(2000)
		for _ = 1, 10 do
			transport:flush(queue, batch)
		end
		expect(#sent).toBe(Transport.BUCKET_SIZE)
		clock.now += 5
		expect(transport:flush(queue, batch)).toBe("sent")
		expect(transport:flush(queue, batch)).toBe("waiting")
		expect(transport:flush(queue, batch, true)).toBe("sent")
	end)

	it("retries 5xx and network errors with backoff, keeping the events", function()
		local transport, clock, sent = setup({ { status = 503 }, { status = 0, error = "timeout" } })
		local queue = fill(10)
		expect(transport:flush(queue, batch)).toBe("retry")
		expect(queue:size()).toBe(10)
		expect(transport:flush(queue, batch)).toBe("waiting")
		clock.now += 2
		expect(transport:flush(queue, batch)).toBe("retry")
		expect(transport.failures).toBe(2)
		clock.now += 3
		expect(transport:flush(queue, batch)).toBe("waiting")
		clock.now += 2
		expect(transport:flush(queue, batch)).toBe("sent")
		expect(transport.failures).toBe(0)
		expect(#sent).toBe(3)
	end)

	it("retries 429 after the server's retryAfter", function()
		local transport, clock = setup({ { status = 429, body = '{"retryAfter":30}' } })
		local queue = fill(5)
		expect(transport:flush(queue, batch)).toBe("retry")
		clock.now += 20
		expect(transport:flush(queue, batch)).toBe("waiting")
		clock.now += 11
		expect(transport:flush(queue, batch)).toBe("sent")
	end)

	it("honours retryAfter on a successful answer", function()
		local body = '{"accepted":5,"duplicates":0,"rejected":[],"retryAfter":15}'
		local transport, clock = setup({ { status = 202, body = body } })
		local queue = fill(400)
		expect(transport:flush(queue, batch)).toBe("sent")
		clock.now += 10
		expect(transport:flush(queue, batch)).toBe("waiting")
		clock.now += 6
		expect(transport:flush(queue, batch)).toBe("sent")
	end)

	it("never retries other 4xx", function()
		local transport, _, sent, logs = setup({ { status = 400 } })
		local queue = fill(5)
		expect(transport:flush(queue, batch)).toBe("dropped")
		expect(queue:size()).toBe(0)
		expect(#sent).toBe(1)
		expect(string.find(logs[1], "400") ~= nil).toBe(true)
	end)

	it("stops for good when the key is refused", function()
		local transport = setup({ { status = 401 } })
		local queue = fill(5)
		expect(transport:flush(queue, batch)).toBe("disabled")
		expect(transport:flush(fill(5), batch)).toBe("disabled")
	end)

	it("logs events the server rejected", function()
		local body = '{"accepted":1,"duplicates":0,"rejected":[{"index":1,"reason":"bad name"}],"retryAfter":null}'
		local transport, _, _, logs = setup({ { status = 200, body = body } })
		transport:flush(fill(2), batch)
		expect(string.find(logs[1], "bad name", 1, true) ~= nil).toBe(true)
	end)
end)

return nil
