-- Everything you can see, made out of plain parts so the game needs no uploads.
local CollectionService = game:GetService("CollectionService")
local Lighting = game:GetService("Lighting")

local Config = require(game:GetService("ReplicatedStorage").AgentTown.Config)

local Builder = {}

local function rgb(r, g, b)
	return Color3.fromRGB(r, g, b)
end

local NAVY, SLATE, WHITE = rgb(26, 40, 80), rgb(62, 84, 138), rgb(225, 235, 255)
local CYAN, PINK, AMBER, VIOLET, BLUE, GOLD, RED =
	rgb(90, 220, 255), rgb(255, 110, 190), rgb(255, 184, 72), rgb(170, 130, 255), rgb(90, 140, 255), rgb(255, 214, 64), rgb(255, 80, 90)

-- Where each thing stands, measured from the middle of a plot.
local SPOTS = {
	observatory = Vector3.new(-44, 0, -8),
	studio = Vector3.new(-24, 0, -38),
	hall = Vector3.new(2, 0, -42),
	workshop = Vector3.new(28, 0, -36),
	scores = Vector3.new(44, 0, -8),
	floor = Vector3.new(50, 0, -42),
	boss = Vector3.new(-48, 0, -42),
}
local SITE_NAMES = {
	observatory = "Observatory", studio = "Film studio", hall = "Board hall",
	workshop = "Clip workshop", scores = "Score tower", floor = "Trip tower",
}
Builder.HOME = Vector3.new(0, 0, -6)
Builder.SPAWN = Vector3.new(0, 4, 40) -- among the lessons, looking at the town
Builder.FIELD = { x = 52, near = 32, far = 62 }

local function part(parent, size, cframe, color, material, extra)
	local p = Instance.new("Part")
	p.Anchored = true
	p.Size = size
	p.CFrame = typeof(cframe) == "Vector3" and CFrame.new(cframe) or cframe
	p.Color = color
	p.Material = material or Enum.Material.SmoothPlastic
	p.TopSurface = Enum.SurfaceType.Smooth
	p.BottomSurface = Enum.SurfaceType.Smooth
	for key, value in extra or {} do
		p[key] = value
	end
	p.Parent = parent
	return p
end

-- A standing cylinder: `across` wide and `tall` high, resting on `base`.
local function drum(parent, base, across, tall, color, material, extra)
	local p = part(parent, Vector3.new(tall, across, across), CFrame.new(base + Vector3.new(0, tall / 2, 0)) * CFrame.Angles(0, 0, math.pi / 2), color, material, extra)
	p.Shape = Enum.PartType.Cylinder
	return p
end

local function block(parent, base, size, color, material, extra)
	return part(parent, size, base + Vector3.new(0, size.Y / 2, 0), color, material, extra)
end

local function sign(adornee, title, detail, color, height, wide)
	local board = Instance.new("BillboardGui")
	board.Name = "Sign"
	board.Size = UDim2.new(wide or 9, 0, detail and 3.4 or 2, 0)
	board.StudsOffsetWorldSpace = Vector3.new(0, height, 0)
	board.MaxDistance = 170
	board.LightInfluence = 0
	local function line(name, text, tint, y, tall)
		local label = Instance.new("TextLabel")
		label.Name = name
		label.BackgroundTransparency = 1
		label.Position = UDim2.fromScale(0, y)
		label.Size = UDim2.fromScale(1, tall)
		label.Font = Enum.Font.GothamBold
		label.Text = text
		label.TextColor3 = tint
		label.TextStrokeTransparency = 0.35
		label.TextScaled = true
		label.Parent = board
	end
	line("Title", title, color, 0, detail and 0.55 or 1)
	if detail then
		line("Detail", detail, WHITE, 0.58, 0.4)
	end
	board.Adornee = adornee
	board.Parent = adornee
	return board
end

local function glow(p, color, range)
	local light = Instance.new("PointLight")
	light.Color = color
	light.Range = range or 14
	light.Brightness = 1.5
	light.Parent = p
end

local function ring(parent, centre, across, color)
	drum(parent, centre + Vector3.new(0, 0.05, 0), across, 0.2, color, Enum.Material.Neon, { CanCollide = false, Transparency = 0.45 })
	drum(parent, centre + Vector3.new(0, 0.1, 0), across - 1.2, 0.2, NAVY, Enum.Material.SmoothPlastic, { CanCollide = false })
end

function Builder.world()
	Lighting.ClockTime = 0.5
	Lighting.Brightness = 2
	Lighting.Ambient = rgb(140, 150, 195)
	Lighting.OutdoorAmbient = rgb(135, 150, 200)
	local air = Instance.new("Atmosphere")
	air.Density = 0.25
	air.Color = rgb(90, 110, 170)
	air.Decay = rgb(20, 26, 60)
	air.Parent = Lighting
	local bloom = Instance.new("BloomEffect")
	bloom.Intensity = 0.4
	bloom.Size = 18
	bloom.Threshold = 1.2
	bloom.Parent = Lighting
end

-- The ground of one plot, its library, and the faint outlines of what is not built yet.
function Builder.plot(index)
	local origin = Vector3.new(((index - 1) % 3 - 1) * 170, 0, math.floor((index - 1) / 3) * 180 - 90)
	local folder = Instance.new("Folder")
	folder.Name = "Plot" .. index

	local ground = Instance.new("Folder")
	ground.Name = "Ground"
	ground.Parent = folder
	block(ground, origin - Vector3.new(0, 2, 0), Vector3.new(136, 2, 136), NAVY)
	for _, edge in { { 0, -68, 136, 1 }, { 0, 68, 136, 1 }, { -68, 0, 1, 136 }, { 68, 0, 1, 136 } } do
		block(ground, origin + Vector3.new(edge[1], 0, edge[2]), Vector3.new(edge[3], 0.6, edge[4]), CYAN, Enum.Material.Neon)
	end
	local field = (Builder.FIELD.near + Builder.FIELD.far) / 2
	block(ground, origin + Vector3.new(0, 0, field), Vector3.new(Builder.FIELD.x * 2 + 6, 0.1, Builder.FIELD.far - Builder.FIELD.near + 6), SLATE, nil, { CanCollide = false, Transparency = 0.5 })

	-- The library: where every lesson ends up.
	local home = origin + Builder.HOME + Vector3.new(0, 0, -8)
	ring(ground, home, 24, CYAN)
	drum(ground, home, 14, 2, SLATE)
	drum(ground, home + Vector3.new(0, 2, 0), 11, 6, rgb(30, 70, 120), Enum.Material.Glass, { Transparency = 0.25 })
	drum(ground, home + Vector3.new(0, 8, 0), 12, 1, CYAN, Enum.Material.Neon)
	local heart = part(ground, Vector3.new(3.4, 3.4, 3.4), CFrame.new(home + Vector3.new(0, 13, 0)) * CFrame.Angles(math.pi / 4, 0, math.pi / 4), CYAN, Enum.Material.Neon, { CanCollide = false })
	CollectionService:AddTag(heart, "Spin")
	glow(heart, CYAN, 26)
	sign(heart, "Library", nil, CYAN, 4)

	for id, spot in SPOTS do
		if id ~= "boss" then
			local site = Instance.new("Folder")
			site.Name = "site_" .. id
			site.Parent = folder
			local base = drum(site, origin + spot, 15, 0.2, SLATE, Enum.Material.Neon, { CanCollide = false, Transparency = 0.45 })
			sign(base, SITE_NAMES[id], "Not built yet", rgb(140, 165, 220), 4, 10)
			-- Four corner posts, so an empty site can be seen from across the town.
			for _, corner in { { -5, -5 }, { 5, -5 }, { -5, 5 }, { 5, 5 } } do
				block(site, origin + spot + Vector3.new(corner[1], 0, corner[2]), Vector3.new(0.4, 5, 0.4), SLATE, Enum.Material.Neon, { CanCollide = false, Transparency = 0.5 })
			end
		end
	end
	return folder, origin
end

local draw = {}

function draw.observatory(model, at)
	drum(model, at, 13, 6, SLATE)
	drum(model, at + Vector3.new(0, 6, 0), 14, 1, VIOLET, Enum.Material.Neon)
	part(model, Vector3.new(11, 11, 11), at + Vector3.new(0, 7, 0), rgb(110, 90, 190), Enum.Material.Glass, { Shape = Enum.PartType.Ball, Transparency = 0.2 })
	part(model, Vector3.new(1.6, 1.6, 9), CFrame.new(at + Vector3.new(0, 11.5, 3)) * CFrame.Angles(-0.6, 0, 0), WHITE, Enum.Material.Metal)
	return 17, VIOLET
end

function draw.studio(model, at)
	block(model, at, Vector3.new(15, 10, 11), rgb(60, 36, 80))
	block(model, at + Vector3.new(0, 10, 0), Vector3.new(16, 1, 12), PINK, Enum.Material.Neon)
	block(model, at + Vector3.new(0, 2, 5.6), Vector3.new(11, 6, 0.3), PINK, Enum.Material.Neon, { Transparency = 0.25 })
	return 15, PINK
end

function draw.workshop(model, at)
	block(model, at, Vector3.new(13, 8, 11), rgb(80, 58, 34))
	for _, side in { -1, 1 } do
		local roof = Instance.new("WedgePart")
		roof.Anchored = true
		roof.Size = Vector3.new(13, 4, 5.5)
		roof.CFrame = CFrame.new(at + Vector3.new(0, 10, side * 2.75)) * CFrame.Angles(0, side > 0 and math.pi or 0, 0)
		roof.Color = AMBER
		roof.Material = Enum.Material.Neon
		roof.Transparency = 0.2
		roof.Parent = model
	end
	return 16, AMBER
end

function draw.scores(model, at)
	for i, tall in { 10, 24, 17 } do
		local x = (i - 2) * 4.4
		block(model, at + Vector3.new(x, 0, 0), Vector3.new(3.8, tall, 3.8), rgb(34, 54, 110))
		block(model, at + Vector3.new(x, tall, 0), Vector3.new(4.2, 0.8, 4.2), BLUE, Enum.Material.Neon)
	end
	return 29, BLUE
end

function draw.hall(model, at)
	block(model, at, Vector3.new(18, 1.5, 12), WHITE)
	for x = -7, 7, 3.5 do
		drum(model, at + Vector3.new(x, 1.5, 4.5), 1.4, 8, WHITE)
	end
	block(model, at + Vector3.new(0, 1.5, -1), Vector3.new(15, 8, 8), SLATE)
	block(model, at + Vector3.new(0, 9.5, 0), Vector3.new(19, 1.4, 13), WHITE)
	block(model, at + Vector3.new(0, 10.9, 0), Vector3.new(12, 2, 8), CYAN, Enum.Material.Neon, { Transparency = 0.3 })
	return 17, WHITE
end

function draw.floor(model, at, level)
	local STOREY = 5
	for i = 1, level do
		local y = (i - 1) * STOREY
		block(model, at + Vector3.new(0, y, 0), Vector3.new(11, STOREY - 0.6, 11), rgb(70, 40, 90))
		block(model, at + Vector3.new(0, y + STOREY - 0.6, 0), Vector3.new(12.4, 0.6, 12.4), PINK, Enum.Material.Neon)
	end
	for i = level + 1, Config.FLOORS do
		block(model, at + Vector3.new(0, (i - 1) * STOREY, 0), Vector3.new(11, 0.25, 11), PINK, Enum.Material.Neon, { CanCollide = false, Transparency = 0.82 })
	end
	if level >= Config.FLOORS then
		block(model, at + Vector3.new(0, level * STOREY, 0), Vector3.new(0.5, 9, 0.5), WHITE, Enum.Material.Metal)
		block(model, at + Vector3.new(2.6, level * STOREY + 6, 0), Vector3.new(5, 3, 0.2), GOLD, Enum.Material.Neon, { CanCollide = false })
	end
	return level * STOREY + 5, PINK
end

-- Draws (or redraws) one building. The whole thing is replaced, so a level can never be drawn twice.
function Builder.building(folder, origin, id, level, title)
	local old = folder:FindFirstChild(id)
	if old then
		old:Destroy()
	end
	local site = folder:FindFirstChild("site_" .. id)
	if site then
		for _, thing in site:GetDescendants() do
			if thing:IsA("BasePart") then
				thing.Transparency = if level > 0 then 1 else (if thing.Size.Y > 1 then 0.5 else 0.45)
			elseif thing:IsA("BillboardGui") then
				thing.Enabled = level < 1
			end
		end
	end
	if level < 1 or not draw[id] then
		return
	end
	local model = Instance.new("Model")
	model.Name = id
	local height, color = draw[id](model, origin + SPOTS[id], level)
	local anchor = block(model, origin + SPOTS[id], Vector3.new(1, 0.2, 1), color, nil, { Transparency = 1, CanCollide = false })
	glow(anchor, color, 22)
	sign(anchor, id == "floor" and ("Trip tower " .. level .. "/" .. Config.FLOORS) or title, nil, color, height, 11)
	model.Parent = folder
end

function Builder.agent(folder, at, number)
	local model = Instance.new("Model")
	model.Name = "Agent" .. number
	local color = ({ CYAN, PINK, AMBER, VIOLET, BLUE, WHITE })[(number - 1) % 6 + 1]
	local body = part(model, Vector3.new(1.8, 2.2, 1.2), at + Vector3.new(0, 2.5, 0), color, Enum.Material.SmoothPlastic, { CanCollide = false, CanQuery = false })
	body.Name = "Body"
	local function limb(size, offset, tint, material)
		part(model, size, body.CFrame * offset, tint, material, { CanCollide = false, CanQuery = false })
	end
	limb(Vector3.new(1.5, 1.5, 1.5), CFrame.new(0, 2, 0), WHITE)
	limb(Vector3.new(1.1, 0.35, 0.2), CFrame.new(0, 2.1, -0.8), color, Enum.Material.Neon)
	for _, side in { -1, 1 } do
		limb(Vector3.new(0.6, 1.4, 0.8), CFrame.new(side * 0.45, -1.8, 0), NAVY)
		limb(Vector3.new(0.5, 1.8, 0.7), CFrame.new(side * 1.2, 0.1, 0), color)
	end
	model.PrimaryPart = body
	model:SetAttribute("From", body.Position)
	model:SetAttribute("To", body.Position)
	model:SetAttribute("Start", 0)
	model:SetAttribute("Duration", 0)
	CollectionService:AddTag(model, "Agent")
	model.Parent = folder
	return model
end

function Builder.lesson(folder, at, gold)
	local color = gold and GOLD or CYAN
	local p = part(folder, Vector3.new(1.5, 1.5, 1.5), CFrame.new(at + Vector3.new(0, 2, 0)) * CFrame.Angles(math.pi / 4, 0, math.pi / 4), color, Enum.Material.Neon, { CanCollide = false, CanQuery = false, CastShadow = false })
	p.Name = "Lesson"
	CollectionService:AddTag(p, "Spin")
	return p
end

function Builder.pad(folder, at, title, detail, color)
	local p = drum(folder, at, 7, 0.5, color or CYAN, Enum.Material.Neon, { CanCollide = false })
	sign(p, title, detail, color or CYAN, 4.2, 10)
	return p
end

function Builder.boss(folder, origin, name)
	local at = origin + SPOTS.boss
	local model = Instance.new("Model")
	model.Name = "Boss"
	ring(model, at, 18, RED)
	local core = part(model, Vector3.new(7, 7, 7), CFrame.new(at + Vector3.new(0, 7, 0)) * CFrame.Angles(math.pi / 4, 0, math.pi / 4), rgb(120, 20, 40), Enum.Material.Neon, { CanCollide = false, Transparency = 0.15 })
	core.Name = "Core"
	CollectionService:AddTag(core, "Spin")
	glow(core, RED, 30)
	for _, side in { -1.4, 1.4 } do
		part(model, Vector3.new(1.1, 1.1, 1.1), at + Vector3.new(side, 8, 5), GOLD, Enum.Material.Neon, { CanCollide = false })
	end
	sign(core, name, "Finish tasks to beat it", RED, 8, 14)
	local prompt = Instance.new("ProximityPrompt")
	prompt.ActionText = "Finish a task"
	prompt.ObjectText = name
	prompt.HoldDuration = 0
	prompt.MaxActivationDistance = 16
	prompt.RequiresLineOfSight = false
	prompt.Parent = core
	model.Parent = folder
	return model, core, prompt
end

return Builder
