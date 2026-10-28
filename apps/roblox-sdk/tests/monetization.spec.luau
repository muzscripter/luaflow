local T = require("./harness")
local Fakes = require("./fakes")
local Monetization = require("../src/ShipLua/Monetization")

local describe, it, expect = T.describe, T.it, T.expect

local function setup()
	local finished = Fakes.signal()
	local lookups = 0
	local purchases = {}
	local rejected = {}
	local monetization = Monetization.new({
		gamePassFinished = finished,
		gamePassPrice = function(id)
			lookups += 1
			return if id == 99 then nil else 400
		end,
		trackPurchase = function(player, itemType, itemId, robux, _properties, id)
			table.insert(purchases, { player = player, itemType = itemType, itemId = itemId, robux = robux, id = id })
			return true
		end,
		spawn = function(callback)
			callback()
		end,
		reject = function(reason)
			table.insert(rejected, reason)
		end,
	})
	monetization:bind()
	return monetization, finished, purchases, rejected, function()
		return lookups
	end
end

describe("Monetization", function()
	it("tracks finished game pass purchases with a cached price", function()
		local _, finished, purchases, _, lookups = setup()
		local player = Fakes.player(1)
		finished:Fire(player, 123, true)
		finished:Fire(player, 123, true)
		finished:Fire(player, 123, false)
		expect(#purchases).toBe(2)
		expect(purchases[1].itemType).toBe("GamePass")
		expect(purchases[1].itemId).toBe("123")
		expect(purchases[1].robux).toBe(400)
		expect(lookups()).toBe(1)
	end)

	it("skips passes whose price cannot be read", function()
		local _, finished, purchases, rejected = setup()
		finished:Fire(Fakes.player(1), 99, true)
		expect(#purchases).toBe(0)
		expect(#rejected).toBe(1)
	end)

	it("tracks developer products from receipt info, keyed by PurchaseId", function()
		local monetization, _, purchases = setup()
		local receipt = { PlayerId = 1, ProductId = 555, CurrencySpent = 25, PurchaseId = "abc123def456" }
		expect(monetization:trackDeveloperProduct(receipt)).toBe(true)
		expect(purchases[1].player).toBe(1)
		expect(purchases[1].itemType).toBe("DeveloperProduct")
		expect(purchases[1].itemId).toBe("555")
		expect(purchases[1].robux).toBe(25)
		expect(purchases[1].id).toBe("dp-abc123def456")
	end)

	it("refuses incomplete receipts", function()
		local monetization, _, purchases, rejected = setup()
		expect(monetization:trackDeveloperProduct({ PlayerId = 1 })).toBe(false)
		expect(monetization:trackDeveloperProduct(nil)).toBe(false)
		expect(#purchases).toBe(0)
		expect(#rejected).toBe(2)
	end)
end)

return nil
