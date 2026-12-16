-- The game: one town for each player. The server decides everything; the screen only shows it, so there is
-- nothing a player's own computer can send that earns a lesson.
local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local ServerScriptService = game:GetService("ServerScriptService")

local shared_ = ReplicatedStorage.AgentTown
local Config = require(shared_.Config)
local Economy = require(shared_.Economy)
local Builder = require(ServerScriptService.Builder)
local Saves = require(ServerScriptService.Saves)

local SLOTS = 6
local TICK = 0.1

local say = Instance.new("RemoteEvent")
say.Name = "Say"
say.Parent = shared_

Builder.world()
local town = Instance.new("Folder")
town.Name = "Town"
town.Parent = workspace

local plots = {} -- by slot
local owned = {} -- by player

local function tell(plot, text)
	say:FireClient(plot.player, text)
end

local function show(plot)
	local state, player = plot.state, plot.player
	player:SetAttribute("Lessons", state.lessons)
	player:SetAttribute("Passive", Economy.passive(state))
	local goal = Economy.goal(state)
	local text
	if goal then
		local price = Economy.price(state, goal.id)
		text = if state.lessons >= price
			then "Step on the " .. goal.name .. " pad"
			else "Next: " .. goal.name .. " (" .. Economy.format(price) .. ")"
	else
		text = "Town complete. Step on the gold pad to start a bigger one."
	end
	player:SetAttribute("Goal", text)
	-- A pad lights up once it can be afforded.
	for _, pad in plot.pads.list do
		pad.part.Transparency = if pad.id == "rebirth" or state.lessons >= Economy.price(state, pad.id) then 0 else 0.7
	end
	local board = player:FindFirstChild("leaderstats")
	if board then
		board.Lessons.Value = state.lessons
		board.Towns.Value = state.towns
	end
end

local function drawPads(plot)
	plot.pads.folder:ClearAllChildren()
	plot.pads.list = {}
	local state = plot.state
	for index, item in Config.ITEMS do
		if Economy.open(state, item.id) then
			local x = (index - (#Config.ITEMS + 1) / 2) * 12
			local price = Economy.price(state, item.id)
			local pad = Builder.pad(plot.pads.folder, plot.origin + Vector3.new(x, 0, 20), item.name, Economy.format(price) .. " lessons")
			pad.Name = item.id
			table.insert(plot.pads.list, { part = pad, id = item.id, armed = false })
		end
	end
	if Economy.complete(state) then
		local pad = Builder.pad(plot.pads.folder, plot.origin + Vector3.new(0, 0, 20), "Start a bigger town", "Everything resets, lessons worth +50%", Color3.fromRGB(255, 214, 64))
		pad.Name = "rebirth"
		table.insert(plot.pads.list, { part = pad, id = "rebirth", armed = false })
	end
end

local function dress(plot)
	for _, item in Config.ITEMS do
		Builder.building(plot.folder, plot.origin, item.id, Economy.level(plot.state, item.id), item.name)
	end
end

local function hire(plot)
	while #plot.agents < Economy.agents(plot.state) do
		local number = #plot.agents + 1
		local at = plot.origin + Builder.HOME + Vector3.new((number - 3.5) * 3, 0, 0)
		local model = Builder.agent(plot.crew, at, number)
		table.insert(plot.agents, { model = model, home = at + Vector3.new(0, 2.5, 0), at = at + Vector3.new(0, 2.5, 0), doing = "idle", bag = 0, count = 0, arrive = 0 })
	end
end

local function dropLesson(plot, lesson)
	local index = table.find(plot.lessons, lesson)
	if index then
		table.remove(plot.lessons, index)
		lesson.part:Destroy()
	end
end

local function send(plot, agent, to, doing)
	local now = workspace:GetServerTimeNow()
	local duration = math.max(0.1, (to - agent.at).Magnitude / Economy.speed(plot.state))
	agent.model:SetAttribute("From", agent.at)
	agent.model:SetAttribute("To", to)
	agent.model:SetAttribute("Duration", duration)
	agent.model:SetAttribute("Start", now)
	agent.at, agent.doing, agent.arrive = to, doing, now + duration
end

local function nearest(plot, from)
	local best, distance
	for _, lesson in plot.lessons do
		if not lesson.taken then
			local d = (lesson.part.Position - from).Magnitude
			if not distance or d < distance then
				best, distance = lesson, d
			end
		end
	end
	return best
end

local function fetch(plot, agent)
	local lesson = nearest(plot, agent.at)
	if not lesson then
		return false
	end
	lesson.taken = true
	agent.target = lesson
	send(plot, agent, Vector3.new(lesson.part.Position.X, agent.home.Y, lesson.part.Position.Z), "fetching")
	return true
end

local function work(plot, now)
	for _, agent in plot.agents do
		if agent.doing == "idle" then
			fetch(plot, agent)
		elseif now >= agent.arrive then
			if agent.doing == "fetching" then
				local lesson = agent.target
				-- The player may have picked it up first.
				if lesson and table.find(plot.lessons, lesson) then
					agent.bag += lesson.worth
					agent.count += 1
					dropLesson(plot, lesson)
				end
				if agent.count >= Economy.carry(plot.state) or not fetch(plot, agent) then
					send(plot, agent, agent.home, "returning")
				end
			elseif agent.doing == "returning" then
				plot.state.lessons += agent.bag
				agent.bag, agent.count, agent.doing = 0, 0, "idle"
			end
		end
	end
end

local function spawnLesson(plot, now)
	local state = plot.state
	if now < plot.nextLesson or #plot.lessons >= Economy.fieldLimit(state) then
		return
	end
	plot.nextLesson = now + Economy.spawnEvery(state)
	local field = Builder.FIELD
	local gold = plot.random:NextNumber() < Economy.goldChance(state)
	local at = plot.origin + Vector3.new(plot.random:NextNumber(-field.x, field.x), 0, plot.random:NextNumber(field.near, field.far))
	table.insert(plot.lessons, { part = Builder.lesson(plot.loose, at, gold), worth = Economy.value(state) * (gold and 5 or 1), taken = false })
end

local function endBoss(plot)
	if plot.boss then
		plot.boss.model:Destroy()
		plot.boss = nil
	end
	plot.nextBoss = workspace:GetServerTimeNow() + Config.BOSS_EVERY
end

local function startBoss(plot, now)
	plot.visits += 1
	local name = Config.BOSSES[(plot.visits - 1) % #Config.BOSSES + 1]
	local model, core, prompt = Builder.boss(plot.folder, plot.origin, name)
	local boss = { model = model, hits = Config.BOSS_HITS, leaves = now + Config.BOSS_STAYS, last = 0, name = name }
	plot.boss = boss
	prompt.Triggered:Connect(function(player)
		local t = os.clock()
		if player ~= plot.player or plot.boss ~= boss or t - boss.last < 0.25 then
			return
		end
		boss.last = t
		boss.hits -= 1
		core.Sign.Detail.Text = boss.hits .. " tasks left"
		core.Size = Vector3.one * (3 + 4 * boss.hits / Config.BOSS_HITS)
		if boss.hits <= 0 then
			local reward = Economy.bossReward(plot.state)
			plot.state.lessons += reward
			tell(plot, name .. " is beaten. +" .. Economy.format(reward) .. " lessons")
			endBoss(plot)
		end
	end)
	tell(plot, name .. " has arrived in your town")
end

local function press(plot, id)
	local state = plot.state
	if id == "rebirth" then
		if not Economy.rebirth(state) then
			return
		end
		endBoss(plot)
		plot.crew:ClearAllChildren()
		plot.loose:ClearAllChildren()
		plot.agents, plot.lessons = {}, {}
		dress(plot)
		hire(plot)
		tell(plot, "A bigger town. Every lesson is now worth more.")
	else
		if not Economy.buy(state, id) then
			return
		end
		local item = Economy.item(id)
		Builder.building(plot.folder, plot.origin, id, Economy.level(state, id), item.name)
		hire(plot)
		tell(plot, item.name .. ": " .. item.does)
		if Economy.complete(state) then
			tell(plot, "Your town is complete!")
		end
	end
	drawPads(plot)
	show(plot)
end

-- The player collects what they walk into, and buys what they stand on. A pad has to be stepped off before it
-- will sell again.
local function walkOver(plot)
	local character = plot.player.Character
	local root = character and character:FindFirstChild("HumanoidRootPart")
	local humanoid = character and character:FindFirstChildOfClass("Humanoid")
	if not root or not humanoid or humanoid.Health <= 0 then
		return
	end
	for i = #plot.lessons, 1, -1 do
		local lesson = plot.lessons[i]
		if (lesson.part.Position - root.Position).Magnitude < 5 then
			plot.state.lessons += lesson.worth
			dropLesson(plot, lesson)
		end
	end
	for _, pad in plot.pads.list do
		local away = pad.part.Position - root.Position
		local on = Vector2.new(away.X, away.Z).Magnitude < 3.6 and math.abs(away.Y) < 8
		if on and pad.armed then
			pad.armed = false
			press(plot, pad.id)
			return
		elseif not on then
			pad.armed = true
		end
	end
end

local function place(plot, character)
	local root = character:WaitForChild("HumanoidRootPart", 10)
	if root then
		task.wait()
		character:PivotTo(CFrame.lookAt(plot.origin + Builder.SPAWN, plot.origin + Builder.SPAWN - Vector3.new(0, 0, 1)))
	end
end

local function join(player)
	local slot
	for i = 1, SLOTS do
		if not plots[i] then
			slot = i
			break
		end
	end
	if not slot then
		player:Kick("This town is full. Try another server.")
		return
	end
	plots[slot] = true -- taken while the save is read
	local saved, read = Saves.load(player.UserId)
	if not player.Parent then
		plots[slot] = nil
		return
	end
	local folder, origin = Builder.plot(slot)
	folder.Parent = town
	local function sub(name)
		local f = Instance.new("Folder")
		f.Name = name
		f.Parent = folder
		return f
	end
	local now = workspace:GetServerTimeNow()
	local plot = {
		slot = slot, player = player, folder = folder, origin = origin, state = Economy.clean(saved), read = read,
		agents = {}, lessons = {}, crew = sub("Agents"), loose = sub("Lessons"), pads = { folder = sub("Pads"), list = {} },
		random = Random.new(), nextLesson = 0, nextPassive = now + 1, nextBoss = now + Config.BOSS_EVERY, visits = 0, shown = 0,
	}
	plots[slot], owned[player] = plot, plot

	local board = Instance.new("Folder")
	board.Name = "leaderstats"
	for _, name in { "Lessons", "Towns" } do
		local value = Instance.new("IntValue")
		value.Name = name
		value.Parent = board
	end
	board.Parent = player

	dress(plot)
	hire(plot)
	drawPads(plot)
	show(plot)
	player.CharacterAdded:Connect(function(character)
		place(plot, character)
	end)
	if player.Character then
		task.spawn(place, plot, player.Character)
	end
	task.delay(3, function()
		if owned[player] == plot and not plot.read and game.PlaceId ~= 0 then
			tell(plot, "Saving is not working right now, so this visit will not be kept.")
		end
		if owned[player] == plot then
			tell(plot, "Walk into the glowing lessons. Your agent brings them home too.")
		end
	end)
end

local function leave(player)
	local plot = owned[player]
	if not plot then
		return
	end
	owned[player] = nil
	if plot.read then
		Saves.save(player.UserId, plot.state)
	end
	plot.folder:Destroy()
	plots[plot.slot] = nil
end

Players.PlayerAdded:Connect(join)
Players.PlayerRemoving:Connect(leave)
for _, player in Players:GetPlayers() do
	task.spawn(join, player)
end

game:BindToClose(function()
	local waiting = 0
	for player, plot in owned do
		if plot.read then
			waiting += 1
			task.spawn(function()
				Saves.save(player.UserId, plot.state)
				waiting -= 1
			end)
		end
	end
	while waiting > 0 do
		task.wait(0.1)
	end
end)

task.spawn(function()
	while true do
		task.wait(60)
		for player, plot in owned do
			if plot.read then
				task.spawn(Saves.save, player.UserId, plot.state)
			end
		end
	end
end)

while true do
	task.wait(TICK)
	local now = workspace:GetServerTimeNow()
	for _, plot in owned do
		spawnLesson(plot, now)
		work(plot, now)
		walkOver(plot)
		if now >= plot.nextPassive then
			plot.nextPassive = now + 1
			plot.state.lessons += Economy.passive(plot.state)
		end
		if plot.boss then
			if now >= plot.boss.leaves then
				tell(plot, plot.boss.name .. " got away")
				endBoss(plot)
			end
		elseif now >= plot.nextBoss then
			startBoss(plot, now)
		end
		if now >= plot.shown then
			plot.shown = now + 0.25
			show(plot)
		end
	end
end
