--!strict
-- Purchase tracking. Game passes are tracked automatically from
-- MarketplaceService.PromptGamePassPurchaseFinished, with the price looked up once per pass.
-- Developer products are tracked only when the game calls ShipLua:TrackDeveloperProduct from its
-- own receipt handler: ShipLua never sets ProcessReceipt, so it cannot break purchase granting.

local Monetization = {}
Monetization.__index = Monetization

type Signal = { Connect: (self: any, callback: (...any) -> ()) -> any }

export type Deps = {
	gamePassFinished: Signal,
	-- Yields; returns the Robux price of a game pass, or nil when it cannot be read.
	gamePassPrice: (gamePassId: number) -> number?,
	trackPurchase: (player: any, itemType: string, itemId: string, robux: number, properties: any, id: string?) -> boolean,
	spawn: (callback: () -> ()) -> (),
	reject: (reason: string) -> (),
}

export type Monetization = typeof(setmetatable(
	{} :: { deps: Deps, prices: { [number]: number }, connection: any },
	Monetization
))

function Monetization.new(deps: Deps): Monetization
	return setmetatable({ deps = deps, prices = {}, connection = nil }, Monetization)
end

function Monetization.priceOf(self: Monetization, gamePassId: number): number?
	local cached = self.prices[gamePassId]
	if cached then
		return cached
	end
	local price = self.deps.gamePassPrice(gamePassId)
	if type(price) == "number" and price >= 0 then
		self.prices[gamePassId] = price
		return price
	end
	return nil
end

function Monetization.onGamePassFinished(self: Monetization, player: any, gamePassId: number, wasPurchased: boolean)
	if not wasPurchased or type(gamePassId) ~= "number" then
		return
	end
	self.deps.spawn(function()
		local price = self:priceOf(gamePassId)
		if price == nil then
			self.deps.reject(`purchase "GamePass:{gamePassId}": price could not be read, so it was not tracked`)
			return
		end
		self.deps.trackPurchase(player, "GamePass", tostring(gamePassId), price, nil, nil)
	end)
end

function Monetization.bind(self: Monetization)
	self.connection = self.deps.gamePassFinished:Connect(function(player, gamePassId, wasPurchased)
		self:onGamePassFinished(player, gamePassId, wasPurchased)
	end)
end

-- Call from your ProcessReceipt (or receipt handler) with the receipt info Roblox passes you.
-- Never yields. The event id comes from PurchaseId, so a receipt delivered twice counts once.
function Monetization.trackDeveloperProduct(self: Monetization, receiptInfo: any): boolean
	if type(receiptInfo) ~= "table" then
		self.deps.reject("TrackDeveloperProduct expects the receiptInfo table from ProcessReceipt")
		return false
	end
	local playerId = receiptInfo.PlayerId
	local productId = receiptInfo.ProductId
	local spent = receiptInfo.CurrencySpent
	if type(playerId) ~= "number" or type(productId) ~= "number" or type(spent) ~= "number" then
		self.deps.reject("TrackDeveloperProduct: receiptInfo needs PlayerId, ProductId and CurrencySpent")
		return false
	end
	local id: string? = nil
	if type(receiptInfo.PurchaseId) == "string" and #receiptInfo.PurchaseId >= 5 then
		id = string.sub("dp-" .. receiptInfo.PurchaseId, 1, 64)
	end
	return self.deps.trackPurchase(playerId, "DeveloperProduct", tostring(productId), spent, nil, id)
end

return Monetization
