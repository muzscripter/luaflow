local T = require("./harness")
local Errors = require("../src/shipLua/Errors")
local Performance = require("../src/shipLua/Performance")

local describe, it, expect = T.describe, T.it, T.expect

local function setup()
	local clock = { now = 0 }
	local sent = {}
	local errors = Errors.new({
		now = function()
			return clock.now
		end,
		scrub = function(text)
			return (string.gsub(text, "Builderman", "<player>"))
		end,
		track = function(name, message, properties)
			table.insert(sent, { name = name, message = message, properties = properties })
			return true
		end,
	})
	return errors, clock, sent
end

describe("Errors", function()
	it("sends each distinct message once per minute", function()
		local errors, clock, sent = setup()
		expect(errors:report("attempt to index nil", "ServerScriptService.Shop")).toBe(true)
		expect(errors:report("attempt to index nil", "ServerScriptService.Shop")).toBe(false)
		clock.now += 61
		expect(errors:report("attempt to index nil", "ServerScriptService.Shop")).toBe(true)
		expect(#sent).toBe(2)
		expect(sent[1].name).toBe("Server:ScriptError")
		expect(sent[1].properties.script).toBe("ServerScriptService.Shop")
	end)

	it("sends at most 10 distinct errors per minute", function()
		local errors, _, sent = setup()
		for n = 1, 25 do
			errors:report("error " .. n, nil)
		end
		expect(#sent).toBe(Errors.MAX_PER_WINDOW)
		expect(errors.suppressed).toBe(15)
	end)

	it("trims to 200 characters and removes player names", function()
		local errors, _, sent = setup()
		errors:report("Workspace.Builderman.Sword: " .. string.rep("x", 300), "Workspace.Builderman.Sword")
		expect(#sent[1].message).toBe(200)
		expect(string.find(sent[1].message, "Builderman", 1, true)).toBeNil()
		expect(sent[1].properties.script).toBe("Workspace.<player>.Sword")
	end)
end)

describe("Performance.sample", function()
	it("sends FPS and memory without a player and survives failing readings", function()
		local tracked = {}
		local deps = {
			fps = function()
				return 59.94
			end,
			memoryMb = function()
				error("not available")
			end,
			playerCount = function()
				return 12
			end,
			track = function(name, value, properties)
				table.insert(tracked, { name = name, value = value, properties = properties })
				return true
			end,
		}
		Performance.sample(deps)
		expect(#tracked).toBe(1)
		expect(tracked[1].name).toBe("Server:FPS")
		expect(tracked[1].value).toBe(59.9)
		expect(tracked[1].properties.players).toBe(12)
	end)
end)

return nil
