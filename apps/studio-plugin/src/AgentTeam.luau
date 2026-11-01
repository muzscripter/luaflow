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
	-- The ⋯ menu that is open, and whether the website link is showing.
	self.menuFor = nil :: string?
	self.showLink = false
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
	end, { small = true })
end

-- The website page, behind a button: plugins cannot open a browser, so it shows a link to copy.
function AgentTeam:renderWebLink(body: Instance, label: string)
	local page = self.ctx.pageUrl()
	if not page then
		return
	end
	if self.showLink then
		local card = Ui.card(body)
		Ui.text(card, label, { size = 12, dim = true })
		Ui.copyable(card, page)
	end
end

function AgentTeam:renderChat(body: Instance, agent: any)
	local top = Instance.new("Frame")
	top.BackgroundTransparency = 1
	top.Size = UDim2.new(1, 0, 0, 28)
	top.LayoutOrder = Ui.nextOrder()
	Ui.hlist(top, 6)
	local back = Ui.iconButton(top, Ui.ICONS.Back, function()
		self:openChat(nil)
	end)
	back.LayoutOrder = 1
	local icon = Ui.avatar(top, agent.name, 22)
	icon.LayoutOrder = 2
	local title = Ui.text(top, agent.name, { medium = true })
	title.AutomaticSize = Enum.AutomaticSize.X
	title.Size = UDim2.fromOffset(0, 20)
	title.TextWrapped = false
	title.LayoutOrder = 3
	top.Parent = body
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
	if self.ctx.pageUrl() then
		Ui.button(body, if self.showLink then "Hide link" else "Reply on web", function()
			self.showLink = not self.showLink
			self.ctx.render()
		end, { small = true })
		self:renderWebLink(body, "Copy this link into your browser to reply:")
	end
end

local function doing(agent: any, stopped: boolean): (string, boolean)
	local detail = if agent.preview
		then agent.preview.from .. ": " .. agent.preview.text
		elseif agent.role and agent.role ~= "" then agent.role
		else (if agent.kind == "COORDINATOR" then "Plans work and hands it to other Agents" else "No chat yet")
	detail = string.gsub(string.sub(detail, 1, 140), "%s+", " ")
	if stopped then
		return "Stopped · " .. detail, false
	elseif not agent.enabled then
		return "Paused · " .. detail, false
	end
	return detail, agent.working == true
end

-- One compact row per Agent, as in the mockup: icon, name, what it is doing (a green dot while it
-- works), "N new", and ⋯ for Pause/Resume and Remove. Clicking the row opens its chat.
function AgentTeam:renderAgent(body: Instance, agent: any, stopped: boolean, canManage: boolean)
	local paused = stopped or not agent.enabled
	local row = Instance.new("TextButton")
	row.Name = "Agent"
	row.Size = UDim2.new(1, 0, 0, 0)
	row.AutomaticSize = Enum.AutomaticSize.Y
	row.BackgroundColor3 = Ui.C.surface
	row.BorderSizePixel = 0
	row.AutoButtonColor = true
	row.Text = ""
	row.LayoutOrder = Ui.nextOrder()
	Ui.corner(row, 6)
	Ui.padding(row, 8, 8)
	Ui.hlist(row, 8)
	row.Activated:Connect(function()
		self:openChat(agent.id)
	end)
	local icon = Ui.avatar(row, agent.name, 28, false, paused)
	icon.LayoutOrder = 1

	local info = Instance.new("Frame")
	info.BackgroundTransparency = 1
	info.Size = UDim2.fromOffset(0, 0)
	info.AutomaticSize = Enum.AutomaticSize.Y
	info.LayoutOrder = 2
	local stack = Instance.new("UIListLayout")
	stack.SortOrder = Enum.SortOrder.LayoutOrder
	stack.Parent = info
	info.Parent = row
	Ui.fill(info)
	local name = Instance.new("TextLabel")
	name.BackgroundTransparency = 1
	name.Size = UDim2.new(1, 0, 0, 18)
	name.TextXAlignment = Enum.TextXAlignment.Left
	name.TextTruncate = Enum.TextTruncate.AtEnd
	name.RichText = true
	name.TextSize = Ui.TEXT - 1
	name.FontFace = Ui.MEDIUM
	name.TextColor3 = if paused then Ui.C.fg2 else Ui.C.fg
	name.Text = agent.name .. (if agent.isPrimary then ' <font color="#' .. Ui.C.brand:ToHex() .. '">★</font>' else "")
	name.LayoutOrder = 1
	name.Parent = info
	local text, live = doing(agent, stopped)
	local line = Instance.new("Frame")
	line.BackgroundTransparency = 1
	line.Size = UDim2.new(1, 0, 0, 16)
	line.LayoutOrder = 2
	Ui.hlist(line, 5)
	line.Parent = info
	if live then
		local dot = Instance.new("Frame")
		dot.Size = UDim2.fromOffset(6, 6)
		dot.BackgroundColor3 = Ui.C.ok
		dot.BorderSizePixel = 0
		dot.LayoutOrder = 1
		Ui.corner(dot, 3)
		dot.Parent = line
	end
	local detail = Instance.new("TextLabel")
	detail.BackgroundTransparency = 1
	detail.Size = UDim2.fromOffset(0, 16)
	detail.TextXAlignment = Enum.TextXAlignment.Left
	detail.TextTruncate = Enum.TextTruncate.AtEnd
	detail.TextSize = Ui.SMALL - 0.5
	detail.FontFace = Ui.FONT
	detail.TextColor3 = Ui.C.fg2
	detail.Text = text
	detail.LayoutOrder = 2
	detail.Parent = line
	Ui.fill(detail)

	local unread = self.unread[agent.id] or 0
	if unread > 0 then
		local badge = Ui.badge(row, unread .. " new", Ui.C.brand)
		badge.LayoutOrder = 3
	end
	if canManage then
		local more = Ui.iconButton(row, Ui.ICONS.More, function()
			self.menuFor = if self.menuFor == agent.id then nil else agent.id
			self.confirmRemove = nil
			self.ctx.render()
		end, { active = self.menuFor == agent.id })
		more.LayoutOrder = 4
	end
	row.Parent = body

	-- The ⋯ menu, under its row.
	if canManage and self.menuFor == agent.id then
		local menu = Ui.row(body)
		local pad = Instance.new("UIPadding")
		pad.PaddingLeft = UDim.new(0, 44)
		pad.Parent = menu
		local busy = self.busy == agent.id
		Ui.button(menu, if busy then "…" elseif agent.enabled then "Pause" else "Resume", function()
			self.menuFor = nil
			self:change(agent.id, "PATCH", "/studio/agent-team/agents/" .. agent.id, { enabled = not agent.enabled })
		end, { small = true })
		if not agent.isPrimary then
			if self.confirmRemove == agent.id then
				Ui.button(menu, "Remove " .. agent.name .. "?", function()
					self.menuFor = nil
					self:change(agent.id, "DELETE", "/studio/agent-team/agents/" .. agent.id)
				end, { small = true, danger = true })
				Ui.button(menu, "Keep", function()
					self.confirmRemove = nil
					self.ctx.render()
				end, { small = true })
			else
				Ui.button(menu, "Remove", function()
					self.confirmRemove = agent.id
					self.ctx.render()
				end, { small = true, danger = true })
			end
		end
	end
end

function AgentTeam:render(body: Instance)
	-- Read again when the list is opened after a while, so "Working" stays roughly true.
	if not self.loading and (self.team == nil or os.clock() - self.loadedAt > 30) and not self.busy then
		task.spawn(function()
			self:load()
		end)
	end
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
	local stopped = team.stopped ~= nil

	-- "Your agents   3 working · 1 paused   + Add agent"
	local working, paused = 0, 0
	for _, agent in team.agents do
		if stopped or not agent.enabled then
			paused += 1
		elseif agent.working then
			working += 1
		end
	end
	local head = Instance.new("Frame")
	head.BackgroundTransparency = 1
	head.Size = UDim2.new(1, 0, 0, 0)
	head.AutomaticSize = Enum.AutomaticSize.Y
	head.LayoutOrder = Ui.nextOrder()
	Ui.hlist(head, 8)
	local title = Ui.text(head, "Your agents", { medium = true, size = 13 })
	title.AutomaticSize = Enum.AutomaticSize.XY
	title.Size = UDim2.new()
	title.TextWrapped = false
	local counts = {}
	if working > 0 then
		table.insert(counts, working .. " working")
	end
	if paused > 0 then
		table.insert(counts, paused .. (if stopped then " stopped" else " paused"))
	end
	local summary = Ui.text(head, table.concat(counts, " · "), { size = 12, dim = true })
	summary.Size = UDim2.new()
	summary.TextWrapped = false
	summary.TextTruncate = Enum.TextTruncate.AtEnd
	Ui.fill(summary)
	if self.ctx.pageUrl() then
		Ui.button(head, "＋ Add agent", function()
			self.showLink = not self.showLink
			self.ctx.render()
		end, { small = true })
	end
	head.Parent = body
	self:renderWebLink(body, "Agents are added and edited on the website. Copy this link into your browser:")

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
	if stopped then
		Ui.notice(body, "warning", "All Agents are stopped" .. (if team.stopped.byYou then " (by you)." else " by " .. tostring(team.stopped.by) .. "."))
	end
	if #team.agents == 0 then
		Ui.empty(body, "No agents yet", "Press Add agent to set one up on the website.")
	end
	local list = Ui.list(body, 6)
	for _, agent in team.agents do
		self:renderAgent(list, agent, stopped, team.canManage)
	end

	-- Stop all (it asks first) and where these Agents also live.
	local footer = Instance.new("Frame")
	footer.BackgroundTransparency = 1
	footer.Size = UDim2.new(1, 0, 0, 0)
	footer.AutomaticSize = Enum.AutomaticSize.Y
	footer.LayoutOrder = Ui.nextOrder()
	local footLayout = Ui.hlist(footer, 8)
	footLayout.Wraps = true
	if team.canManage and stopped then
		Ui.button(footer, if self.busy == "all" then "…" else "Resume all", function()
			self:change("all", "POST", "/studio/agent-team/resume")
		end, { primary = true, small = true })
	elseif team.canManage and self.confirmRemove == "all" then
		-- Stopping every Agent halts their running work for the whole studio: ask first.
		Ui.button(footer, if self.busy == "all" then "…" else "Stop every Agent?", function()
			self:change("all", "POST", "/studio/agent-team/stop")
		end, { danger = true, small = true })
		Ui.button(footer, "Cancel", function()
			self.confirmRemove = nil
			self.ctx.render()
		end, { small = true })
	elseif team.canManage and #team.agents > 0 then
		Ui.button(footer, "Stop all", function()
			self.confirmRemove = "all"
			self.ctx.render()
		end, { danger = true, small = true })
	end
	local note = Ui.text(footer, "Same agents as the Agents page on shiplua.com", { size = 12, dim = true })
	note.AutomaticSize = Enum.AutomaticSize.XY
	note.Size = UDim2.new()
	note.TextWrapped = false
	footer.Parent = body
end

return AgentTeam
