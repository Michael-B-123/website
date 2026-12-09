CREATE TABLE IF NOT EXISTS team_users (
  email TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  role TEXT NOT NULL CHECK(role IN ('scout','scouting_lead','admin')),
  access_level TEXT DEFAULT 'active'
);
CREATE TABLE IF NOT EXISTS app_settings (
  key TEXT PRIMARY KEY,
  value TEXT
);
CREATE TABLE IF NOT EXISTS resources (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT,
  url TEXT,
  type TEXT
);
CREATE TABLE IF NOT EXISTS scouting_matches (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  event_key TEXT DEFAULT '',
  match_num TEXT,
  team_num TEXT,
  position TEXT,
  scout_email TEXT,
  data_json TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS pit_reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  event_key TEXT DEFAULT '',
  team_num TEXT,
  scout_email TEXT,
  data_json TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS inventory_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT,
  stock INTEGER DEFAULT 0
);
CREATE TABLE IF NOT EXISTS scout_schedule (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  time_slot TEXT,
  red1 TEXT,
  red2 TEXT,
  red3 TEXT,
  blue1 TEXT,
  blue2 TEXT,
  blue3 TEXT
);
CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  actor TEXT NOT NULL,
  action TEXT NOT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
