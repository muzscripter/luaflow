local T = require("./harness")
local Config = require("../src/shipLua/Config")

local describe, it, expect = T.describe, T.it, T.expect

describe("Config.resolve", function()
	it("fills defaults", function()
		local config = Config.resolve({ endpoint = "https://api.example.com/" }) :: any
		expect(config.endpoint).toBe("https://api.example.com")
		expect(config.maxQueueSize).toBe(2000)
		expect(config.flushSeconds).toBe(10)
		expect(config.debug).toBe(false)
		expect(config.trackErrors).toBe(false)
		expect(config.shutdownBudgetSeconds).toBe(15)
	end)

	it("takes PascalCase options and refuses the same option twice", function()
		local config = Config.resolve({ Endpoint = "https://api.example.com", Build = "1.2.0", MaxQueueSize = 500 }) :: any
		expect(config.endpoint).toBe("https://api.example.com")
		expect(config.build).toBe("1.2.0")
		expect(config.maxQueueSize).toBe(500)
		local twice, problem = Config.resolve({ Endpoint = "https://a.example.com", endpoint = "https://b.example.com" })
		expect(twice).toBeNil()
		expect(string.find(problem :: string, "Endpoint", 1, true) ~= nil).toBe(true)
	end)

	it("needs an endpoint until the download fills one in", function()
		local config, problem = Config.resolve(nil)
		expect(config).toBeNil()
		expect(problem ~= nil).toBe(true)
	end)

	it("refuses unknown options, wrong types and out-of-range numbers", function()
		local base = "https://api.example.com"
		expect((Config.resolve({ endpoint = base, enviroment = "test" }))).toBeNil()
		expect((Config.resolve({ endpoint = base, debug = "yes" }))).toBeNil()
		expect((Config.resolve({ endpoint = base, maxQueueSize = 5 }))).toBeNil()
		expect((Config.resolve({ endpoint = base, shutdownBudgetSeconds = 25 }))).toBeNil()
		expect((Config.resolve({ endpoint = base, build = string.rep("1", 41) }))).toBeNil()
		expect((Config.resolve({ endpoint = "http://api.example.com" }))).toBeNil()
		expect((Config.resolve({ endpoint = base, key = "sk_live_123" }))).toBeNil()
	end)

	it("accepts a path on the endpoint", function()
		local config = Config.resolve({ endpoint = "https://example.com/api" }) :: any
		expect(config.endpoint).toBe("https://example.com/api")
	end)

	it("knows test keys", function()
		expect(Config.isTestKey("slk_test_abc")).toBe(true)
		expect(Config.isTestKey("slk_live_abc")).toBe(false)
		expect(Config.isTestKey(nil)).toBe(false)
	end)
end)

return nil
