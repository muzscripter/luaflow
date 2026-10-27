--!strict
-- game:BindToClose handler: ends open sessions and sends what is queued, within a time budget
-- (at most 20 s, Roblox gives all BindToClose callbacks 30 s together).

local Shutdown = {}

export type Deps = {
	now: () -> number,
	wait: (seconds: number) -> (),
	finishSessions: () -> (),
	-- Sends one batch ignoring the rate limit; returns the Transport outcome.
	flush: () -> string,
	queueSize: () -> number,
	budgetSeconds: number,
}

-- Returns how many events were still queued when it stopped.
function Shutdown.run(deps: Deps): number
	local deadline = deps.now() + math.min(deps.budgetSeconds, 20)
	deps.finishSessions()
	while deps.queueSize() > 0 and deps.now() < deadline do
		local outcome = deps.flush()
		if outcome == "disabled" or outcome == "empty" then
			break
		elseif outcome == "retry" or outcome == "waiting" then
			deps.wait(math.min(1, math.max(0, deadline - deps.now())))
		end
	end
	return deps.queueSize()
end

return Shutdown
