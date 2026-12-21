-- Extracts the default DTC payload of one aircraft straight from the DCS install.
--
-- Run with DCS's own Lua 5.1 (bin/luae.exe) and the DCS install root as cwd:
--   luae.exe <this file> <descriptor path> <terrain id>
-- e.g. luae.exe extract-defaults.lua CoreMods/aircraft/F-16C/DTC/F-16C_50_DTC.lua Syria
--
-- Table mode prints one global defined by a Lua file (threat catalogs etc.):
--   luae.exe <this file> --table <lua file> <global name>
--
-- Import mode loads a .dtc through the descriptor's own setData(), the code DCS
-- runs when you open a cartridge, and prints what returnData() gives back:
--   luae.exe <this file> --import <descriptor.lua> <file.dtc>
--
-- It mirrors me_managerDTC.loadDescriptor(): the descriptor runs in a sandbox
-- whose GUI and map hooks are no-op stubs, then init() and returnData() are called
-- exactly as the Mission Editor does for a new cartridge. The result is printed
-- with DCS's own Scripts/JSON.lua, so it matches a cartridge saved by the game.

local tableMode = arg[1] == '--table'
local importMode = arg[1] == '--import'
local descriptorPath = (tableMode or importMode) and arg[2] or arg[1]
local tableName = tableMode and arg[3] or nil
local importFile = importMode and arg[3] or nil
local terrainId = (not tableMode and not importMode and arg[2]) or 'Syria'
assert(descriptorPath, 'usage: extract-defaults.lua <descriptor.lua> [terrainId] | --table <file.lua> <global>')

local JSON = assert(loadfile('Scripts/JSON.lua'))()

local function recursiveCopyTable(dest, source)
  local seen = {}
  local function copy(d, s)
    for k, v in pairs(s) do
      if type(v) == 'table' then
        if seen[v] == nil then
          d[k] = d[k] or {}
          seen[v] = d[k]
          copy(d[k], v)
        else
          d[k] = seen[v]
        end
      else
        d[k] = v
      end
    end
  end
  copy(dest, source)
end

local function traverseTable(t, maxLevel, level)
  return t
end

local noop = function() end
local widgets = {}
local emptyList = function() return {} end

local env = {
  print = function() end,
  table = table, pairs = pairs, ipairs = ipairs, type = type,
  tostring = tostring, string = string, tonumber = tonumber,
  math = math, next = next,
  traverseTable = traverseTable,
  recursiveCopyTable = recursiveCopyTable,
  -- Minimal widget store: pages read back what they wrote (text, state, wData).
  onAction = function(widget, action, value)
    if type(action) ~= 'string' then return nil end
    local w = widgets[widget]
    if not w then w = {}; widgets[widget] = w end
    if action == 'setText' then w.text = value
    elseif action == 'setState' then w.state = value
    elseif action == 'setWData' then w.wData = value
    elseif action == 'getText' then return w.text ~= nil and tostring(w.text) or ''
    elseif action == 'getState' then return w.state or false
    elseif action == 'getWData' then return w.wData or { Value = 0 }
    elseif action == 'getVisible' then return false
    elseif action:sub(1, 3) == 'get' then return 0
    end
    return nil
  end,
  setPosition = noop,
  setSize = noop,
  wsTypeToString = function(t) return string.format('%d.%d.%d.%d', t[1] or 0, t[2] or 0, t[3] or 0, t[4] or 0) end,
  setDisplayNames = noop,
  getCurrentScrollPosition = function() return 0 end,
  setCurrentScrollPosition = noop,
  getAirdromes = emptyList,
  getAltitude = function() return 0 end,
  getAircraftPosition = function() return nil end,
  getMagVar = function() return 0 end,
  getLandingCourse = function() return 0 end,
  getTime = function() return 0 end,
  timeToDHMS = function() return 0, 0, 0, 0 end,
  getCurrentTerrainID = function() return terrainId end,
  getCurrentTerrainBounds = function() return { 0, 0, 0 }, { 0, 0, 0 } end,
  showWarningWindow = noop,
  getBeaconsNavaids = emptyList,
  getBeaconsRSBN = emptyList,
  getBeaconsPRMGLocalizer = emptyList,
  getBeaconsPRMGGlideslope = emptyList,
  getBeaconsILS = emptyList,
  getBeaconsTacan = emptyList,
  isNavyTacan = function() return false end,
  convertLatLonToMeters = function() return 0, 0 end,
  convertMetersToLatLon = function() return 0, 0 end,
  setPanMapState = noop,
  setEditDTCWaypointState = noop,
  setAddDTCWaypointState = noop,
  addWaypoint = noop,
  updateWaypoint = noop,
  removeWaypoint = noop,
  removeAllWaypoints = noop,
  setupDescriptorCallbacks = noop,
  selectWaypointById = noop,
  -- Same shapes as me_managerDTC; only shown in edit boxes, never stored.
  getCoords_LatLonStandard = function() return { lat = { d = 'N', g = 0, m = 0, s = 0 }, lon = { d = 'E', g = 0, m = 0, s = 0 } } end,
  getCoords_LatLonDec = function() return { lat = { d = 'N', g = 0, m = 0, s = 0 }, lon = { d = 'E', g = 0, m = 0, s = 0 } } end,
  getCoords_LatLonPrecise = function() return { lat = { d = 'N', g = 0, m = 0, s = 0 }, lon = { d = 'E', g = 0, m = 0, s = 0 } } end,
  getCoords_MGRS_Grid = function() return { '37S', 'BV', '00000', '00000' } end,
  convertLatLonStandardToMeters = function() return 0, 0 end,
  convertLatLonMinutesDecimalToMeters = function() return 0, 0 end,
  convertLatLonPreciseToMeters = function() return 0, 0 end,
  convertMGRSGRIDToMeters = function() return 0, 0 end,
  setMapPosition = noop,
  updateManager_Add = noop,
  getTemperatureAndPressureAtPoint = function() return 288.15, 101325 end,
  isDTCVisible = function() return false end,
}

-- Same as the Mission Editor: a missing file is skipped silently.
env.dofile = function(name)
  local chunk = loadfile(name)
  if not chunk then
    io.stderr:write('skip missing ' .. tostring(name) .. '\n')
    return
  end
  setfenv(chunk, env)
  return chunk()
end

-- Seed the widget store with the initial state/text of the descriptor's dialog
-- (<descriptor>.dlg), like DCS does when it builds the DTC window.
local function seedWidgets(dlgPath)
  local chunk = loadfile(dlgPath)
  if not chunk then return end
  local dlgEnv = {}
  setfenv(chunk, dlgEnv)
  if not pcall(chunk) or type(dlgEnv.dialog) ~= 'table' then return end
  local function walk(children)
    if type(children) ~= 'table' then return end
    for name, node in pairs(children) do
      if type(node) == 'table' then
        local params = node.params or {}
        widgets[name] = { state = params.state, text = params.text }
        walk(node.children)
      end
    end
  end
  walk(dlgEnv.dialog.children)
end
seedWidgets((descriptorPath:gsub('%.lua$', '.dlg')))

local chunk = assert(loadfile(descriptorPath))
setfenv(chunk, env)
chunk()

if tableMode then
  io.write(JSON:encode_pretty(assert(env[tableName], 'global not found: ' .. tostring(tableName))))
  return
end

if env.init then env.init() end

if importMode then
  local f = assert(io.open(importFile, 'rb'))
  local cartridge = JSON:decode(f:read('*a'))
  f:close()
  env.setData(cartridge.data)
  io.write(JSON:encode_pretty({ data = env.returnData(), name = cartridge.name, type = cartridge.type }))
  return
end

local data = env.returnData()

io.write(JSON:encode_pretty({ data = data, name = 'DEFAULT', type = data.type }))
