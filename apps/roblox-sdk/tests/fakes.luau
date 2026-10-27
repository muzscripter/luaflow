-- Small stand-ins for Roblox signals and Players, for the specs.
local Fakes = {}

function Fakes.signal()
	local listeners = {}
	return {
		Connect = function(_self, callback)
			table.insert(listeners, callback)
			return {}
		end,
		Fire = function(_self, ...)
			for _, callback in listeners do
				callback(...)
			end
		end,
	}
end

function Fakes.players()
	local present = {}
	local players = {
		PlayerAdded = Fakes.signal(),
		PlayerRemoving = Fakes.signal(),
		GetPlayers = function(_self)
			return table.clone(present)
		end,
	}
	function players.join(player)
		table.insert(present, player)
		players.PlayerAdded:Fire(player)
	end
	function players.leave(player)
		players.PlayerRemoving:Fire(player)
		table.remove(present, table.find(present, player) :: number)
	end
	return players
end

function Fakes.player(userId: number)
	return { UserId = userId, Name = "Player" .. userId }
end

-- Collects delayed callbacks so a spec can run them when it wants.
function Fakes.scheduler()
	local scheduled = {}
	return {
		delay = function(seconds, callback)
			table.insert(scheduled, { seconds = seconds, callback = callback })
		end,
		spawn = function(callback)
			callback()
		end,
		runAll = function()
			local due = scheduled
			scheduled = {}
			for _, item in due do
				item.callback()
			end
		end,
		count = function()
			return #scheduled
		end,
	}
end

return Fakes
