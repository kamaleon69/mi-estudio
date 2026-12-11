CREATE TABLE IF NOT EXISTS traffic (
  day TEXT NOT NULL,
  visitor TEXT NOT NULL,
  network TEXT NOT NULL,
  visits INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (day, visitor)
);

CREATE TABLE IF NOT EXISTS site_settings (
  key TEXT PRIMARY KEY NOT NULL,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS admin_login_attempts (
  bucket TEXT PRIMARY KEY NOT NULL,
  period INTEGER NOT NULL,
  attempts INTEGER NOT NULL
);
