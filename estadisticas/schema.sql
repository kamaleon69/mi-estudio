CREATE TABLE IF NOT EXISTS traffic (
  day TEXT NOT NULL,
  visitor TEXT NOT NULL,
  network TEXT NOT NULL,
  visits INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (day, visitor)
);
