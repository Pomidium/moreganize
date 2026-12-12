CREATE TABLE items(
  id INTEGER PRIMARY KEY, path TEXT UNIQUE, name TEXT, stem TEXT, kind TEXT,
  size INTEGER, sha TEXT, mtime REAL, added REAL,
  summary TEXT, body TEXT, tags TEXT DEFAULT '', described INTEGER DEFAULT 0);
CREATE INDEX items_stem ON items(stem);
CREATE TABLE tags(item INTEGER REFERENCES items(id) ON DELETE CASCADE, tag TEXT,
  PRIMARY KEY(item, tag)) WITHOUT ROWID;
CREATE INDEX tags_tag ON tags(tag);
CREATE TABLE links(src INTEGER REFERENCES items(id) ON DELETE CASCADE,
  dst INTEGER REFERENCES items(id) ON DELETE CASCADE, rel TEXT DEFAULT '',
  PRIMARY KEY(src, dst, rel)) WITHOUT ROWID;
CREATE INDEX links_dst ON links(dst);
CREATE TABLE refs(src INTEGER REFERENCES items(id) ON DELETE CASCADE, target TEXT,
  PRIMARY KEY(src, target)) WITHOUT ROWID;
CREATE INDEX refs_target ON refs(target);
CREATE TABLE blobs(item INTEGER PRIMARY KEY REFERENCES items(id) ON DELETE CASCADE, data BLOB);
CREATE TABLE log(at REAL, action TEXT, item TEXT, detail TEXT);
CREATE VIEW doc AS SELECT id,
  name || char(10) || tags || char(10) || summary || char(10) || body AS text FROM items;
PRAGMA user_version=1;
