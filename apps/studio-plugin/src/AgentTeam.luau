-- The studio's Agents, from the plugin: who they are, what each is doing, and on/off, remove and
-- "Stop all". Creating and editing Agents stays on the website. The server checks every change
-- (owners and admins only), so this list only hides buttons the person could not use anyway.
local HttpService = game:GetService("HttpService")

local Ui = require(script.Parent.Ui)

local AgentTeam = {}
AgentTeam.__index = AgentTeam

export type Context = {
	api: () -> any,
	render: () -> (),
	-- The website's Agents page, for adding and editing Agents.
	pageUrl: () -> string?,
	-- When the person last read each Agent's chat (ISO time), kept in plugin settings.
	seen: () -> { [string]: string },
	setSeen: (seen: { [string]: string }) -> (),
}

function AgentTeam.new(ctx: Context)
	local self = setmetatable({}, AgentTeam)
	self.ctx = ctx
	self.team = nil :: any
	self.loading = false
	self.loadedAt = 0
	self.problem = nil :: string?
	self.busy = nil :: string? -- id of the Agent (or "all") a change is waiting on
	self.confirmRemove = nil :: string?
	-- Lines per Agent (latest 30) and how many came in since the person last looked.
	self.messages = {} :: { [string]: { any } }
	self.unread = {} :: { [string]: number }
	self.openAgent = nil :: string?
	self.showNew = false
	-- What the list last drew from, to skip redraws that change nothing.
	self.shown = nil :: string?
	-- Said once when the chat that was open belongs to an Agent someone removed.
	self.notice = nil :: string?
	return self
end

function AgentTeam:load()
	if self.loading then
		return
	end
	self.loading = true
	local response = self.ctx.api():request("GET", "/studio/agent-team")
	self.loading = false
	self.loadedAt = os.clock()
	local before = self.shown
	if response.ok then
		self.team = response.body
		self.problem = nil
		self:countNew()
		if self.openAgent then
			self:fetch(self.openAgent)
		end
	else
		self.problem = response.message
	end
	-- Redraw only when something the person sees changed, so a timer read does not reset
	-- what they are doing in the panel.
	local ok, shown = pcall(function()
		return HttpService:JSONEncode({
			team = self.team or false,
			unread = self.unread,
			problem = self.problem or false,
			chat = (self.openAgent and self.messages[self.openAgent]) or false,
		})
	end)
	self.shown = if ok then shown else nil
	if self.shown == nil or self.shown ~= before then
		self.ctx.render()
	end
end

-- Runs one change, then reads the list again so it shows what the server now has.
function AgentTeam:change(key: string, method: string, path: string, payload: any?)
	if self.busy then
		return
	end
	self.busy = key
	self.confirmRemove = nil
	self.ctx.render()
	local response = self.ctx.api():request(method, path, payload)
	self.busy = nil
	if not response.ok then
		self.problem = response.message
		self.ctx.render()
		return
	end
	self:load()
end

-- ISO times compare as text when both are UTC with the same format, which the server sends.
local function newer(at: string?, than: string?): boolean
	return at ~= nil and (than == nil or at > than)
end

-- Reads the chats that changed since the person last looked, and counts the lines others sent.
function AgentTeam:countNew()
	local seen = self.ctx.seen()
	for _, agent in self.team.agents do
		local preview = agent.preview
		if preview and newer(preview.at, seen[agent.id]) then
			self:fetch(agent.id)
			local count = 0
			for _, line in self.messages[agent.id] or {} do
				if not line.fromYou and newer(line.at, seen[agent.id]) then
					count += 1
				end
			end
			self.unread[agent.id] = count
		else
			self.unread[agent.id] = 0
		end
	end
end

function AgentTeam:fetch(agentId: string)
	local response = self.ctx.api():request("GET", "/studio/agent-team/agents/" .. agentId .. "/messages")
	if response.ok then
		self.messages[agentId] = response.body.messages
	end
end

-- Marks these Agents' chats as read up to their latest line.
function AgentTeam:markSeen(ids: { string })
	local seen = table.clone(self.ctx.seen())
	for _, id in ids do
		local lines = self.messages[id]
		local last = lines and lines[#lines]
		if last then
			seen[id] = last.at
		end
		self.unread[id] = 0
	end
	self.ctx.setSeen(seen)
end

-- Who sent the unread lines, most first, and how many lines in all.
function AgentTeam:newSummary(): (number, { string }, { string })
	local total, names, ids = 0, {}, {}
	for _, agent in self.team.agents do
		local count = self.unread[agent.id] or 0
		if count > 0 then
			total += count
			table.insert(names, agent.name)
			table.insert(ids, agent.id)
		end
	end
	return total, names, ids
end

-- How many lines came in that the person has not read, for the Agents button.
function AgentTeam:unreadCount(): number
	local total = 0
	for _, count in self.unread do
		total += count
	end
	return total
end

function AgentTeam:openChat(agentId: string?)
	self.openAgent = agentId
	self.showNew = false
	if agentId then
		task.spawn(function()
			self:fetch(agentId)
			self:markSeen({ agentId })
			self.ctx.render()
		end)
	end
	self.ctx.render()
end

-- Lines from the Agents that sent new ones, oldest first, each with who sent it.
function AgentTeam:renderNew(body: Instance, ids: { string })
	local seen = self.ctx.seen()
	local lines = {}
	for _, id in ids do
		for _, line in self.messages[id] or {} do
			if not line.fromYou and newer(line.at, seen[id]) then
				table.insert(lines, line)
			end
		end
	end
	table.sort(lines, function(a, b)
		return a.at < b.at
	end)
	for _, line in lines do
		Ui.agentMessage(body, line.from, line.text, false)
	end
	Ui.button(body, "Mark as read", function()
		self:markSeen(ids)
		self.showNew = false
		self.ctx.render()
	end, { width = 110 })
end

function AgentTeam:renderChat(body: Instance, agent: any)
	Ui.button(body, "← All agents", function()
		self:openChat(nil)
	end, { width = 100 })
	local top = Ui.row(body)
	Ui.avatar(top, agent.name, 22)
	local title = Ui.text(top, agent.name, { bold = true })
	title.AutomaticSize = Enum.AutomaticSize.XY
	title.Size = UDim2.fromOffset(0, 22)
	local lines = self.messages[agent.id]
	if not lines then
		Ui.progress(body, "Reading the chat…")
		return
	end
	if #lines == 0 then
		Ui.empty(body, "No messages yet", "Start a chat with " .. agent.name .. " on the website.")
	end
	for _, line in lines do
		Ui.agentMessage(body, line.from, line.text, line.fromYou)
	end
	local page = self.ctx.pageUrl()
	if page then
		Ui.text(body, "Reply on the website:", { size = 12, dim = true })
		Ui.copyable(body, page)
	end
end

local function doing(agent: any, stopped: boolean): (string, Color3)
	if stopped then
		return "Stopped", Ui.C.warn
	elseif not agent.enabled then
		return "Paused", Ui.C.fg3
	elseif agent.working then
		return "Working", Ui.C.ok
	end
	return "Idle", Ui.C.fg3
end

function AgentTeam:renderAgent(body: Instance, agent: any, stopped: boolean, canManage: boolean)
	local card = Ui.card(body)
	local top = Ui.row(card)
	local label, color = doing(agent, stopped)
	Ui.avatar(top, agent.name, 20)
	local name = Ui.text(top, agent.name .. (if agent.isPrimary then "  ★" else ""), { bold = true, size = 13 })
	name.AutomaticSize = Enum.AutomaticSize.XY
	name.Size = UDim2.fromOffset(0, 20)
	Ui.badge(top, label, color)
	local unread = self.unread[agent.id] or 0
	if unread > 0 then
		Ui.badge(top, unread .. " new", Ui.C.accent)
	end
	local detail = if agent.preview
		then agent.preview.from .. ": " .. agent.preview.text
		elseif agent.role and agent.role ~= "" then agent.role
		else (if agent.kind == "COORDINATOR" then "Plans work and hands it to other Agents" else "No chat yet")
	Ui.text(card, string.sub(detail, 1, 140), { size = 12, dim = true })
	local actions = Ui.row(card)
	Ui.button(actions, "Messages", function()
		self:openChat(agent.id)
	end, { width = 84 })
	if not canManage then
		return
	end
	local busy = self.busy == agent.id
	Ui.button(actions, if busy then "…" elseif agent.enabled then "Pause" else "Resume", function()
		self:change(agent.id, "PATCH", "/studio/agent-team/agents/" .. agent.id, { enabled = not agent.enabled })
	end, { width = 72 })
	if agent.isPrimary then
		return
	end
	if self.confirmRemove == agent.id then
		Ui.button(actions, "Remove " .. agent.name .. "?", function()
			self:change(agent.id, "DELETE", "/studio/agent-team/agents/" .. agent.id)
		end, { danger = true })
		Ui.button(actions, "Keep", function()
			self.confirmRemove = nil
			self.ctx.render()
		end, { width = 52 })
	else
		Ui.button(actions, "Remove", function()
			self.confirmRemove = agent.id
			self.ctx.render()
		end, { width = 72 })
	end
end

function AgentTeam:render(body: Instance)
	-- Read again when the list is opened after a while, so "Working" stays roughly true.
	if not self.loading and (self.team == nil or os.clock() - self.loadedAt > 30) and not self.busy then
		task.spawn(function()
			self:load()
		end)
	end
	Ui.section(body, "Your agents", "What each one is doing. Pause one, remove one, or stop them all.")
	if self.problem then
		Ui.notice(body, "error", self.problem)
	end
	local team = self.team
	if not team then
		Ui.progress(body, "Loading your agents…")
		return
	end
	if self.openAgent then
		for _, agent in team.agents do
			if agent.id == self.openAgent then
				self:renderChat(body, agent)
				return
			end
		end
		-- Removed on the website (or by another member) while its chat was open here.
		self.openAgent = nil
		self.notice = "That Agent was removed, so its chat is closed."
	end
	if self.notice then
		Ui.notice(body, "info", self.notice)
		self.notice = nil
	end
	local total, names, ids = self:newSummary()
	if total > 0 then
		Ui.messageSummary(body, total, names, function()
			self.showNew = not self.showNew
			self.ctx.render()
		end)
		if self.showNew then
			self:renderNew(body, ids)
		end
	end
	local stopped = team.stopped ~= nil
	if stopped then
		Ui.notice(body, "warning", "All Agents are stopped" .. (if team.stopped.byYou then " (by you)." else " by " .. tostring(team.stopped.by) .. "."))
	end
	for _, agent in team.agents do
		self:renderAgent(body, agent, stopped, team.canManage)
	end
	local footer = Ui.row(body)
	if team.canManage and stopped then
		Ui.button(footer, if self.busy == "all" then "…" else "Resume all", function()
			self:change("all", "POST", "/studio/agent-team/resume")
		end, { primary = true })
	elseif team.canManage and self.confirmRemove == "all" then
		-- Stopping every Agent halts their running work for the whole studio: ask first.
		Ui.button(footer, if self.busy == "all" then "…" else "Stop every Agent?", function()
			self:change("all", "POST", "/studio/agent-team/stop")
		end, { danger = true })
		Ui.button(footer, "Cancel", function()
			self.confirmRemove = nil
			self.ctx.render()
		end, { width = 64 })
	elseif team.canManage then
		Ui.button(footer, "Stop all", function()
			self.confirmRemove = "all"
			self.ctx.render()
		end, { danger = true, width = 80 })
	end
	Ui.button(footer, "Refresh", function()
		self:load()
	end, { width = 72 })
	local page = self.ctx.pageUrl()
	if page then
		Ui.text(body, "Add or edit an Agent on the website:", { size = 12, dim = true })
		Ui.copyable(body, page)
	end
end

return AgentTeam
