--!strict
-- Optional server health samples, once a minute per server and never tied to a player:
-- "Server:FPS" (workspace:GetRealPhysicsFPS) and "Server:MemoryMb" (Stats:GetTotalMemoryUsageMb).

local Performance = {}

Performance.INTERVAL_SECONDS = 60

export type Deps = {
	fps: () -> number,
	memoryMb: () -> number,
	playerCount: () -> number,
	track: (name: string, value: number, properties: any) -> boolean,
}

local function round(value: number, places: number): number
	local factor = 10 ^ places
	return math.floor(value * factor + 0.5) / factor
end

-- Takes one sample. Each reading is protected so a failing call never stops the loop.
function Performance.sample(deps: Deps)
	local properties = { players = deps.playerCount() }
	local okFps, fps = pcall(deps.fps)
	if okFps and type(fps) == "number" then
		deps.track("Server:FPS", round(fps, 1), properties)
	end
	local okMemory, memory = pcall(deps.memoryMb)
	if okMemory and type(memory) == "number" then
		deps.track("Server:MemoryMb", round(memory, 1), properties)
	end
end

-- Runs in its own thread; `sleep` yields for the given seconds, `running` says when to stop.
function Performance.run(deps: Deps, sleep: (seconds: number) -> (), running: () -> boolean)
	while running() do
		sleep(Performance.INTERVAL_SECONDS)
		if running() then
			Performance.sample(deps)
		end
	end
end

return Performance
