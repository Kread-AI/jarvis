-- The rules of the money, with nothing from the Roblox world in them, so they can be checked on their own.
local Config = require(script.Parent.Config)

local Economy = {}

local byId = {}
for _, item in Config.ITEMS do
	byId[item.id] = item
end

function Economy.item(id)
	return byId[id]
end

function Economy.new()
	return { lessons = 0, levels = {}, towns = 0 }
end

function Economy.level(state, id)
	return state.levels[id] or 0
end

function Economy.price(state, id)
	local item = byId[id]
	return math.floor(item.cost * item.growth ^ Economy.level(state, id) + 0.5)
end

-- Whether the pad is on offer: not finished, and what it builds on is already there.
function Economy.open(state, id)
	local item = byId[id]
	if not item or Economy.level(state, id) >= item.max then
		return false
	end
	for need, level in item.needs or {} do
		if Economy.level(state, need) < level then
			return false
		end
	end
	return true
end

function Economy.buy(state, id)
	if not Economy.open(state, id) then
		return false
	end
	local price = Economy.price(state, id)
	if state.lessons < price then
		return false
	end
	state.lessons -= price
	state.levels[id] = Economy.level(state, id) + 1
	return true
end

local function bonus(state)
	return 1 + 0.5 * state.towns
end

function Economy.value(state)
	local worth = (2 + Economy.level(state, "bright")) * (Economy.level(state, "studio") > 0 and 1.25 or 1)
	return math.max(1, math.floor(worth * bonus(state) + 0.5))
end

function Economy.agents(state)
	return 1 + Economy.level(state, "agent")
end

function Economy.speed(state)
	return 14 + 3 * Economy.level(state, "boots")
end

function Economy.carry(state)
	return Economy.level(state, "workshop") > 0 and 2 or 1
end

function Economy.spawnEvery(state)
	return Economy.level(state, "observatory") > 0 and 0.35 or 0.8
end

function Economy.fieldLimit(state)
	return Economy.level(state, "observatory") > 0 and 30 or 16
end

function Economy.goldChance(state)
	return Economy.level(state, "scores") > 0 and 0.12 or 0
end

-- Lessons a second the town earns with nobody walking.
function Economy.passive(state)
	return math.floor((5 * Economy.level(state, "hall") + 3 * Economy.level(state, "floor")) * bonus(state))
end

function Economy.complete(state)
	for _, item in Config.ITEMS do
		if Economy.level(state, item.id) < item.max then
			return false
		end
	end
	return true
end

-- A finished town can be started again, bigger: everything resets and every lesson is worth half as much again.
function Economy.rebirth(state)
	if not Economy.complete(state) then
		return false
	end
	state.lessons, state.levels = 0, {}
	state.towns += 1
	return true
end

function Economy.bossReward(state)
	return 25 + 15 * (Economy.passive(state) + Economy.value(state) * Economy.agents(state))
end

-- The cheapest thing on offer: what the player is working towards.
function Economy.goal(state)
	local best
	for _, item in Config.ITEMS do
		if Economy.open(state, item.id) and (not best or Economy.price(state, item.id) < Economy.price(state, best.id)) then
			best = item
		end
	end
	return best
end

-- Saved data is only trusted as far as it makes sense.
function Economy.clean(raw)
	local state = Economy.new()
	if type(raw) ~= "table" then
		return state
	end
	local function whole(value, limit)
		if type(value) ~= "number" or value ~= value or value < 0 then
			return 0
		end
		return math.floor(math.min(value, limit))
	end
	state.lessons = whole(raw.lessons, 1e12)
	state.towns = whole(raw.towns, 1000)
	if type(raw.levels) == "table" then
		for _, item in Config.ITEMS do
			local level = whole(raw.levels[item.id], item.max)
			if level > 0 then
				state.levels[item.id] = level
			end
		end
	end
	return state
end

function Economy.format(number)
	local text = tostring(math.floor(number))
	local grouped = text:reverse():gsub("(%d%d%d)", "%1,"):reverse()
	return (grouped:gsub("^,", ""))
end

return Economy
