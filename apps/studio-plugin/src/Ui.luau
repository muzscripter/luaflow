-- Small helpers that build the panel out of plain instances, coloured by the Studio theme.
local Ui = {}

local Colors = Enum.StudioStyleGuideColor

local function theme(color: Enum.StudioStyleGuideColor, modifier: Enum.StudioStyleGuideModifier?): Color3
	local studio = settings().Studio
	return studio.Theme:GetColor(color, modifier or Enum.StudioStyleGuideModifier.Default)
end
Ui.theme = theme

Ui.SEVERITY_COLORS = {
	CRITICAL = Color3.fromRGB(229, 72, 77),
	HIGH = Color3.fromRGB(240, 128, 60),
	MEDIUM = Color3.fromRGB(230, 180, 60),
	LOW = Color3.fromRGB(110, 160, 230),
	INFO = Color3.fromRGB(150, 150, 160),
}
Ui.ACCENT = Color3.fromRGB(64, 196, 150)

local order = 0
local function nextOrder(): number
	order += 1
	return order
end

function Ui.clear(container: Instance)
	for _, child in container:GetChildren() do
		if not child:IsA("UIListLayout") and not child:IsA("UIPadding") then
			child:Destroy()
		end
	end
end

function Ui.list(parent: Instance, padding: number?): Frame
	local frame = Instance.new("Frame")
	frame.BackgroundTransparency = 1
	frame.Size = UDim2.new(1, 0, 0, 0)
	frame.AutomaticSize = Enum.AutomaticSize.Y
	frame.LayoutOrder = nextOrder()
	local layout = Instance.new("UIListLayout")
	layout.SortOrder = Enum.SortOrder.LayoutOrder
	layout.Padding = UDim.new(0, padding or 6)
	layout.Parent = frame
	frame.Parent = parent
	return frame
end

function Ui.row(parent: Instance): Frame
	local frame = Instance.new("Frame")
	frame.BackgroundTransparency = 1
	frame.Size = UDim2.new(1, 0, 0, 0)
	frame.AutomaticSize = Enum.AutomaticSize.Y
	frame.LayoutOrder = nextOrder()
	local layout = Instance.new("UIListLayout")
	layout.FillDirection = Enum.FillDirection.Horizontal
	layout.SortOrder = Enum.SortOrder.LayoutOrder
	layout.Padding = UDim.new(0, 6)
	layout.Wraps = true
	layout.Parent = frame
	frame.Parent = parent
	return frame
end

export type TextOptions = {
	size: number?,
	bold: boolean?,
	color: Color3?,
	mono: boolean?,
	dim: boolean?,
}

function Ui.text(parent: Instance, text: string, options: TextOptions?): TextLabel
	local opts: TextOptions = options or {}
	local label = Instance.new("TextLabel")
	label.BackgroundTransparency = 1
	label.Size = UDim2.new(1, 0, 0, 0)
	label.AutomaticSize = Enum.AutomaticSize.Y
	label.TextWrapped = true
	label.TextXAlignment = Enum.TextXAlignment.Left
	label.TextYAlignment = Enum.TextYAlignment.Top
	label.RichText = false
	label.Text = text
	label.TextSize = opts.size or 14
	label.Font = if opts.mono then Enum.Font.Code elseif opts.bold then Enum.Font.GothamBold else Enum.Font.Gotham
	label.TextColor3 = opts.color
		or if opts.dim then theme(Colors.DimmedText) else theme(Colors.MainText)
	label.LayoutOrder = nextOrder()
	label.Parent = parent
	return label
end

export type ButtonOptions = {
	primary: boolean?,
	width: number?,
}

function Ui.button(parent: Instance, text: string, onClick: () -> (), options: ButtonOptions?): TextButton
	local opts: ButtonOptions = options or {}
	local button = Instance.new("TextButton")
	button.AutoButtonColor = true
	button.Size = if opts.width then UDim2.new(0, opts.width, 0, 28) else UDim2.new(1, 0, 0, 30)
	button.AutomaticSize = if opts.width then Enum.AutomaticSize.X else Enum.AutomaticSize.None
	button.Text = text
	button.TextSize = 14
	button.Font = Enum.Font.GothamMedium
	button.BackgroundColor3 = if opts.primary then Ui.ACCENT else theme(Colors.Button)
	button.TextColor3 = if opts.primary then Color3.fromRGB(10, 20, 16) else theme(Colors.ButtonText)
	button.BorderSizePixel = 0
	button.LayoutOrder = nextOrder()
	local corner = Instance.new("UICorner")
	corner.CornerRadius = UDim.new(0, 4)
	corner.Parent = button
	local pad = Instance.new("UIPadding")
	pad.PaddingLeft = UDim.new(0, 10)
	pad.PaddingRight = UDim.new(0, 10)
	pad.Parent = button
	button.Activated:Connect(onClick)
	button.Parent = parent
	return button
end

function Ui.input(parent: Instance, placeholder: string, multiline: boolean?): TextBox
	local box = Instance.new("TextBox")
	box.Size = UDim2.new(1, 0, 0, if multiline then 64 else 28)
	box.ClearTextOnFocus = false
	box.MultiLine = multiline == true
	box.TextWrapped = multiline == true
	box.TextXAlignment = Enum.TextXAlignment.Left
	box.TextYAlignment = if multiline then Enum.TextYAlignment.Top else Enum.TextYAlignment.Center
	box.PlaceholderText = placeholder
	box.Text = ""
	box.TextSize = 14
	box.Font = Enum.Font.Gotham
	box.BackgroundColor3 = theme(Colors.InputFieldBackground)
	box.TextColor3 = theme(Colors.MainText)
	box.PlaceholderColor3 = theme(Colors.DimmedText)
	box.BorderSizePixel = 0
	box.LayoutOrder = nextOrder()
	local pad = Instance.new("UIPadding")
	pad.PaddingLeft = UDim.new(0, 6)
	pad.PaddingRight = UDim.new(0, 6)
	pad.PaddingTop = UDim.new(0, 4)
	pad.Parent = box
	local stroke = Instance.new("UIStroke")
	stroke.Color = theme(Colors.InputFieldBorder)
	stroke.Parent = box
	box.Parent = parent
	return box
end

-- Read-only text the user can select and copy (Studio plugins cannot open a browser).
function Ui.copyable(parent: Instance, text: string, mono: boolean?): TextBox
	local box = Ui.input(parent, "")
	box.Text = text
	box.TextEditable = false
	box.Font = if mono then Enum.Font.Code else Enum.Font.Gotham
	return box
end

function Ui.card(parent: Instance, accent: Color3?): Frame
	local frame = Ui.list(parent, 4)
	frame.BackgroundTransparency = 0
	frame.BackgroundColor3 = theme(Colors.Item)
	local corner = Instance.new("UICorner")
	corner.CornerRadius = UDim.new(0, 4)
	corner.Parent = frame
	local pad = Instance.new("UIPadding")
	pad.PaddingLeft = UDim.new(0, 8)
	pad.PaddingRight = UDim.new(0, 8)
	pad.PaddingTop = UDim.new(0, 6)
	pad.PaddingBottom = UDim.new(0, 6)
	pad.Parent = frame
	if accent then
		local stroke = Instance.new("UIStroke")
		stroke.Color = accent
		stroke.Transparency = 0.4
		stroke.Parent = frame
	end
	return frame
end

return Ui
