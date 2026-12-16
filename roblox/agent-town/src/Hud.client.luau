-- The player's screen: the lesson count, what to do next, messages, and smooth movement for the agents.
local CollectionService = game:GetService("CollectionService")
local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local RunService = game:GetService("RunService")
local TweenService = game:GetService("TweenService")

local shared_ = ReplicatedStorage:WaitForChild("AgentTown")
local Economy = require(shared_:WaitForChild("Economy"))
local player = Players.LocalPlayer

local gui = Instance.new("ScreenGui")
gui.Name = "AgentTownHud"
gui.ResetOnSpawn = false
gui.Parent = player:WaitForChild("PlayerGui")

local function panel(name, y, width, height)
	local frame = Instance.new("Frame")
	frame.Name = name
	frame.AnchorPoint = Vector2.new(0.5, 0)
	frame.Position = UDim2.new(0.5, 0, 0, y)
	frame.Size = UDim2.new(0.62, 0, 0, height)
	frame.BackgroundColor3 = Color3.fromRGB(12, 20, 44)
	frame.BackgroundTransparency = 0.2
	local round = Instance.new("UICorner")
	round.CornerRadius = UDim.new(0, 14)
	round.Parent = frame
	local edge = Instance.new("UIStroke")
	edge.Color = Color3.fromRGB(90, 220, 255)
	edge.Transparency = 0.5
	edge.Parent = frame
	local limit = Instance.new("UISizeConstraint")
	limit.MaxSize = Vector2.new(width, height)
	limit.Parent = frame
	frame.Parent = gui
	return frame
end

local function label(parent, name, y, height, size, color)
	local text = Instance.new("TextLabel")
	text.Name = name
	text.BackgroundTransparency = 1
	text.Position = UDim2.new(0, 8, 0, y)
	text.Size = UDim2.new(1, -16, 0, height)
	text.Font = Enum.Font.GothamBold
	text.TextColor3 = color
	text.TextScaled = true
	local limit = Instance.new("UITextSizeConstraint")
	limit.MaxTextSize = size
	limit.Parent = text
	text.Parent = parent
	return text
end

local card = panel("Card", 8, 420, 74)
local count = label(card, "Count", 6, 38, 34, Color3.fromRGB(140, 232, 255))
local goal = label(card, "Goal", 46, 22, 18, Color3.fromRGB(225, 235, 255))

local toast = panel("Toast", 90, 520, 40)
toast.Visible = false
local message = label(toast, "Message", 8, 24, 20, Color3.fromRGB(255, 214, 64))

local function refresh()
	local lessons = player:GetAttribute("Lessons") or 0
	local passive = player:GetAttribute("Passive") or 0
	count.Text = Economy.format(lessons) .. " lessons" .. (passive > 0 and ("  +" .. Economy.format(passive) .. "/s") or "")
	goal.Text = player:GetAttribute("Goal") or "Building your town..."
end
for _, name in { "Lessons", "Passive", "Goal" } do
	player:GetAttributeChangedSignal(name):Connect(refresh)
end
refresh()

local queue, showing = {}, false
local function nextMessage()
	if showing or #queue == 0 then
		return
	end
	showing = true
	message.Text = table.remove(queue, 1)
	toast.Visible = true
	task.delay(3, function()
		toast.Visible = false
		showing = false
		nextMessage()
	end)
end
shared_:WaitForChild("Say").OnClientEvent:Connect(function(text)
	table.insert(queue, text)
	if #queue > 2 then
		table.remove(queue, 1) -- old news is dropped, not read out late
	end
	nextMessage()
end)

-- The server says where each agent is going and when it set off; the walking is drawn here, every frame.
RunService.RenderStepped:Connect(function()
	local now = workspace:GetServerTimeNow()
	for _, agent in CollectionService:GetTagged("Agent") do
		local body = agent.PrimaryPart
		local from, to = agent:GetAttribute("From"), agent:GetAttribute("To")
		if body and from and to then
			local duration = agent:GetAttribute("Duration")
			local t = duration > 0 and math.clamp((now - agent:GetAttribute("Start")) / duration, 0, 1) or 1
			local at = from:Lerp(to, t)
			local way = (to - from) * Vector3.new(1, 0, 1)
			if t < 1 then
				at += Vector3.new(0, math.abs(math.sin(now * 12)) * 0.4, 0)
			end
			agent:PivotTo(way.Magnitude > 0.1 and CFrame.lookAt(at, at + way) or CFrame.new(at))
		end
	end
	for _, thing in CollectionService:GetTagged("Spin") do
		thing.CFrame = CFrame.new(thing.Position) * CFrame.Angles(0, now * 1.4, 0) * CFrame.Angles(math.pi / 4, 0, math.pi / 4)
	end
end)
