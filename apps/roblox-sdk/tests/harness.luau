--!strict
-- A tiny test harness for the pure ShipLua modules, run with Lune (`lune run tests/run.luau`).

local Harness = {}

type Case = { name: string, run: () -> () }

local cases: { Case } = {}
local prefix = ""

function Harness.describe(name: string, body: () -> ())
	local outer = prefix
	prefix = outer .. name .. " > "
	body()
	prefix = outer
end

function Harness.it(name: string, run: () -> ())
	table.insert(cases, { name = prefix .. name, run = run })
end

local function show(value: any): string
	if type(value) == "string" then
		return string.format("%q", value)
	end
	return tostring(value)
end

local function deepEqual(a: any, b: any): boolean
	if type(a) ~= "table" or type(b) ~= "table" then
		return a == b
	end
	for key, value in a do
		if not deepEqual(value, b[key]) then
			return false
		end
	end
	for key in b do
		if a[key] == nil then
			return false
		end
	end
	return true
end

function Harness.expect(actual: any)
	return {
		toBe = function(expected: any)
			if actual ~= expected then
				error(`expected {show(expected)}, got {show(actual)}`, 2)
			end
		end,
		toEqual = function(expected: any)
			if not deepEqual(actual, expected) then
				error("tables differ", 2)
			end
		end,
		toBeNil = function()
			if actual ~= nil then
				error(`expected nil, got {show(actual)}`, 2)
			end
		end,
		toBeTruthy = function()
			if not actual then
				error(`expected a truthy value, got {show(actual)}`, 2)
			end
		end,
	}
end

-- Runs every registered case; returns the number of failures.
function Harness.run(): number
	local failures = 0
	for _, case in cases do
		local ok, problem = pcall(case.run)
		if ok then
			print("  ok   " .. case.name)
		else
			failures += 1
			print("  FAIL " .. case.name .. "\n       " .. tostring(problem))
		end
	end
	print(`{#cases - failures} passed, {failures} failed`)
	return failures
end

return Harness
