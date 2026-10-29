-- Connects this Studio to the shipLua CLI on the same computer, so the person's own AI tool
-- (Claude Code, Codex, Cursor through shiplua-mcp) can read the open place and propose changes.
-- Studio plugins cannot accept connections, so the plugin asks the CLI for work on 127.0.0.1
-- and sends back each answer. Off until the person turns it on and enters the bridge code.
local HttpService = game:GetService("HttpService")

local Bridge = {}
Bridge.__index = Bridge

export type Handler = (args: { [string]: any }) -> any

export type State = {
	running: boolean,
	connected: boolean,
	problem: string?,
	cli: { [string]: any }?,
}

function Bridge.new(port: number, handlers: { [string]: Handler }, info: () -> { [string]: any }, onChange: () -> ())
	local self = setmetatable({}, Bridge)
	self.port = port
	self.handlers = handlers
	self.info = info
	self.onChange = onChange
	self.code = ""
	self.serial = 0
	self.state = { running = false, connected = false, problem = nil, cli = nil } :: State
	return self
end

function Bridge:post(path: string, body: { [string]: any }): (boolean, any, number)
	local sent, result = pcall(function()
		return HttpService:RequestAsync({
			Url = "http://127.0.0.1:" .. self.port .. path,
			Method = "POST",
			Headers = { ["Content-Type"] = "application/json", ["x-shiplua-bridge"] = self.code },
			Body = HttpService:JSONEncode(body),
		})
	end)
	if not sent then
		return false, tostring(result), 0
	end
	local decoded = nil
	pcall(function()
		decoded = HttpService:JSONDecode(result.Body)
	end)
	return result.StatusCode >= 200 and result.StatusCode < 300, decoded, result.StatusCode
end

function Bridge:setState(connected: boolean, problem: string?)
	if self.state.connected ~= connected or self.state.problem ~= problem then
		self.state.connected = connected
		self.state.problem = problem
		self.onChange()
	end
end

-- Runs one request from the CLI and posts its answer; a failing handler becomes an error answer.
function Bridge:serve(request: { [string]: any })
	local handler = self.handlers[request.tool]
	local ok, result
	if handler then
		ok, result = pcall(handler, if type(request.args) == "table" then request.args else {})
	else
		ok, result = false, "This shipLua plugin does not know " .. tostring(request.tool) .. ". Update the plugin."
	end
	local body = { id = request.id, ok = ok }
	if ok then
		body.result = result
	else
		body.error = string.gsub(tostring(result), "^.-:%d+: ", "")
	end
	local sent = self:post("/bridge/result", body)
	if not sent then
		-- An answer too large or not encodable: say so instead of leaving the agent waiting.
		self:post("/bridge/result", { id = request.id, ok = false, error = "Studio could not send the answer (too large?)." })
	end
end

function Bridge:start(code: string)
	self.code = string.upper(string.gsub(code, "[^%a]", ""))
	self.serial += 1
	local serial = self.serial
	self.state.running = true
	self.onChange()
	task.spawn(function()
		local failures = 0
		while serial == self.serial do
			local ok, body, status = self:post("/bridge/poll", self.info())
			if serial ~= self.serial then
				return
			end
			if ok and type(body) == "table" then
				failures = 0
				self.state.cli = if type(body.cli) == "table" then body.cli else nil
				self:setState(true, nil)
				for _, request in (if type(body.requests) == "table" then body.requests else {}) do
					task.spawn(function()
						self:serve(request)
					end)
				end
			else
				failures += 1
				local problem = if status == 401
					then "The bridge code does not match. Copy it again from the shiplua window."
					elseif status == 0 and type(body) == "string" and string.find(body, "Http", 1, true)
					then "Allow HTTP requests for shipLua when Studio asks (localhost), then try again."
					else "Waiting for shiplua on this computer. Run \"shiplua bridge\", or start your AI tool with shiplua-mcp."
				self:setState(false, problem)
				task.wait(math.min(2 + failures, 10))
			end
		end
	end)
end

function Bridge:stop()
	self.serial += 1
	self.state.running = false
	self.state.connected = false
	self.state.problem = nil
	self.onChange()
end

return Bridge
