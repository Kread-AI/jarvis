-- Keeping a player's town between visits. In an unpublished place Roblox has nowhere to keep it, and the game
-- plays on without saving.
local DataStoreService = game:GetService("DataStoreService")

local Saves = {}

local ok, store = pcall(function()
	return DataStoreService:GetDataStore("AgentTown_v1")
end)
if not ok then
	store = nil
end

-- Returns what was saved, and whether reading worked. A failed read must never be saved over.
function Saves.load(userId)
	if not store then
		return nil, false
	end
	for attempt = 1, 3 do
		local read, result = pcall(store.GetAsync, store, "p_" .. userId)
		if read then
			return result, true
		end
		warn("Agent Town could not read a save: " .. tostring(result))
		-- Studio refusing access will not change by asking again.
		if attempt == 3 or string.find(tostring(result), "Studio") then
			break
		end
		task.wait(attempt)
	end
	return nil, false
end

function Saves.save(userId, state)
	if not store then
		return false
	end
	local data = { lessons = state.lessons, levels = table.clone(state.levels), towns = state.towns }
	local wrote = pcall(store.UpdateAsync, store, "p_" .. userId, function()
		return data
	end)
	return wrote
end

return Saves
