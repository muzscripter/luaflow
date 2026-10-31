-- Talks to the shipLua API with HttpService. Studio asks you to allow the domain the first time.
local HttpService = game:GetService("HttpService")

local Config = require(script.Parent.Config)

local Api = {}
Api.__index = Api

export type Response = {
	ok: boolean,
	status: number,
	body: any,
	message: string,
}

function Api.new(baseUrl: string, getToken: () -> string?)
	local self = setmetatable({}, Api)
	self.baseUrl = string.gsub(baseUrl, "/+$", "")
	self.getToken = getToken
	return self
end

local function messageFrom(status: number, body: any): string
	if type(body) == "table" and type(body.error) == "table" and type(body.error.message) == "string" then
		return body.error.message
	end
	if type(body) == "table" and type(body.message) == "string" then
		return body.message
	end
	if status == 0 then
		return "shipLua could not be reached. Check your internet connection and that Studio may use HTTP for this plugin."
	end
	return "shipLua answered with an error (" .. tostring(status) .. ")."
end

-- method: "GET" | "POST" | "DELETE". `raw` sends the body as a gzip-compressed octet stream.
function Api:request(method: string, path: string, body: any?, raw: boolean?): Response
	local headers: { [string]: string } = { Accept = "application/json" }
	local token = self.getToken()
	if token then
		headers.Authorization = "Bearer " .. token
		-- Lets the dashboard show which plugin version each Studio runs.
		headers["x-shiplua-plugin"] = Config.version
	end
	local options: { [string]: any } = {
		Url = self.baseUrl .. "/v1" .. path,
		Method = method,
		Headers = headers,
	}
	if body ~= nil then
		if raw then
			headers["Content-Type"] = "application/octet-stream"
			options.Body = body
			options.Compress = Enum.HttpCompression.Gzip
		else
			headers["Content-Type"] = "application/json"
			options.Body = HttpService:JSONEncode(body)
		end
	end
	local sent, result = pcall(function()
		return HttpService:RequestAsync(options)
	end)
	if not sent then
		local text = tostring(result)
		if string.find(text, "Http requests", 1, true) or string.find(text, "permission", 1, true) then
			return { ok = false, status = 0, body = nil, message = "Allow HTTP requests for the shipLua plugin when Studio asks, then try again." }
		end
		return { ok = false, status = 0, body = nil, message = messageFrom(0, nil) }
	end
	local decoded: any = nil
	if result.Body and #result.Body > 0 then
		local parsed, value = pcall(function()
			return HttpService:JSONDecode(result.Body)
		end)
		if parsed then
			decoded = value
		end
	end
	local ok = result.StatusCode >= 200 and result.StatusCode < 300
	return {
		ok = ok,
		status = result.StatusCode,
		body = decoded,
		message = if ok then "" else messageFrom(result.StatusCode, decoded),
	}
end

-- Reads a public JSON document outside the API, such as the site's latest plugin version.
function Api.getJson(url: string): any?
	local sent, result = pcall(function()
		return HttpService:RequestAsync({ Url = url, Method = "GET", Headers = { Accept = "application/json" } })
	end)
	if not sent or result.StatusCode ~= 200 then
		return nil
	end
	local parsed, value = pcall(function()
		return HttpService:JSONDecode(result.Body)
	end)
	return if parsed then value else nil
end

return Api
