--!strict
-- Bounded in-memory event queue. Never yields and never errors, so gameplay code can call it
-- freely. When full, the oldest low-priority event makes room; sessions, purchases, exposures
-- and feedback are never dropped for a design or performance event. Every drop is counted.

local Queue = {}
Queue.__index = Queue

type Item = { category: string }

-- Losing these would skew retention, revenue or experiment results.
local HIGH_PRIORITY: { [string]: boolean } = {
	session_start = true,
	session_end = true,
	purchase = true,
	exposure = true,
	-- A player took the time to write it.
	feedback = true,
}

export type Queue = typeof(setmetatable({} :: { items: { any }, capacity: number, dropped: number }, Queue))

function Queue.new(capacity: number): Queue
	assert(capacity >= 1, "queue capacity must be at least 1")
	return setmetatable({ items = {}, capacity = capacity, dropped = 0 }, Queue)
end

function Queue.isHighPriority(category: string): boolean
	return HIGH_PRIORITY[category] == true
end

local function oldestLowPriority(items: { any }): number?
	for index, item in items do
		if not HIGH_PRIORITY[(item :: Item).category] then
			return index
		end
	end
	return nil
end

-- Adds an event. Returns false when the event itself had to be dropped.
function Queue.push(self: Queue, item: any): boolean
	local items = self.items
	if #items >= self.capacity then
		local index = oldestLowPriority(items)
		if index == nil then
			-- Everything queued matters more than (or as much as) this event.
			self.dropped += 1
			return false
		end
		table.remove(items, index)
		self.dropped += 1
	end
	table.insert(items, item)
	return true
end

-- Removes and returns up to `count` of the oldest events.
function Queue.take(self: Queue, count: number): { any }
	local items = self.items
	local n = math.min(count, #items)
	local taken = table.move(items, 1, n, 1, {})
	local remaining = table.move(items, n + 1, #items, 1, {})
	self.items = remaining
	return taken
end

-- Puts events that could not be sent back at the front, in their original order.
function Queue.putBack(self: Queue, events: { any })
	if #events == 0 then
		return
	end
	local merged = table.move(events, 1, #events, 1, {})
	table.move(self.items, 1, #self.items, #merged + 1, merged)
	while #merged > self.capacity do
		local index = oldestLowPriority(merged) or #merged
		table.remove(merged, index)
		self.dropped += 1
	end
	self.items = merged
end

function Queue.size(self: Queue): number
	return #self.items
end

return Queue
