-- Runs the Luau specs with Lune, from apps/roblox-sdk: `lune run tests/run.luau`.
local process = require("@lune/process")
local Harness = require("./harness")

require("./config.spec")
require("./events.spec")
require("./queue.spec")
require("./transport.spec")
require("./session.spec")
require("./remote.spec")
require("./monetization.spec")
require("./errors.spec")
require("./shutdown.spec")
require("./feedback.spec")

process.exit(if Harness.run() == 0 then 0 else 1)
