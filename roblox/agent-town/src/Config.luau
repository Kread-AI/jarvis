-- Every number in the game. Change a price or a pace here, then run build.py.
local Config = {}

Config.FLOORS = 10
Config.BOSS_EVERY = 150 -- seconds between boss visits
Config.BOSS_STAYS = 45
Config.BOSS_HITS = 15
Config.BOSSES = { "The Procrastinator", "Scroll Beast", "Snooze Golem", "The Draft Hoarder", "Lag Wraith", "Later Dragon" }

-- In pad order. `cost` is the first level's price and `growth` multiplies it for each level after.
Config.ITEMS = {
	{ id = "agent", name = "Hire an agent", does = "One more agent brings lessons home", cost = 15, growth = 3, max = 5 },
	{ id = "boots", name = "Faster agents", does = "Agents move quicker", cost = 30, growth = 2.6, max = 5, needs = { agent = 1 } },
	{ id = "observatory", name = "Observatory", does = "Lessons appear twice as often", cost = 40, growth = 1, max = 1, needs = { agent = 1 } },
	{ id = "bright", name = "Better lessons", does = "Every lesson is worth more", cost = 60, growth = 2.5, max = 6, needs = { observatory = 1 } },
	{ id = "studio", name = "Film studio", does = "A quarter more from every lesson", cost = 200, growth = 1, max = 1, needs = { observatory = 1 } },
	{ id = "workshop", name = "Clip workshop", does = "Agents carry two at once", cost = 500, growth = 1, max = 1, needs = { studio = 1 } },
	{ id = "scores", name = "Score tower", does = "Some lessons turn gold: worth five", cost = 900, growth = 1, max = 1, needs = { workshop = 1 } },
	{ id = "hall", name = "Board hall", does = "The town earns by itself", cost = 1500, growth = 1, max = 1, needs = { scores = 1 } },
	{ id = "floor", name = "Trip tower floor", does = "Each floor earns more by itself", cost = 600, growth = 1.45, max = 10, needs = { hall = 1 } },
}

return Config
