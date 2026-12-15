CREATE TABLE accounts(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  handle TEXT UNIQUE NOT NULL COLLATE NOCASE, name TEXT NOT NULL,
  salt BLOB, digest BLOB,
  CHECK((salt IS NULL AND digest IS NULL) OR (salt IS NOT NULL AND digest IS NOT NULL AND length(salt)=16 AND length(digest)=32))
);
CREATE TABLE avatars(account INTEGER PRIMARY KEY REFERENCES accounts(id), url TEXT UNIQUE NOT NULL, data BLOB NOT NULL);
CREATE TABLE applications(
  id INTEGER PRIMARY KEY, account INTEGER NOT NULL REFERENCES accounts(id), body TEXT NOT NULL,
  created INTEGER NOT NULL, state TEXT NOT NULL CHECK(state IN ('pending','withdrawn','approved','rejected')), decided INTEGER
);
CREATE UNIQUE INDEX pending_application ON applications(account) WHERE state='pending';
CREATE TABLE comments(
  no INTEGER PRIMARY KEY AUTOINCREMENT, account INTEGER NOT NULL REFERENCES accounts(id),
  post TEXT NOT NULL, generation INTEGER NOT NULL, at INTEGER NOT NULL, text TEXT NOT NULL,
  reply INTEGER, state TEXT NOT NULL CHECK(state IN ('published','hidden'))
);
CREATE INDEX thread_order ON comments(post,generation,state,no);
CREATE INDEX by_author ON comments(account,no DESC);
CREATE TABLE reports(
  no INTEGER NOT NULL REFERENCES comments(no) ON DELETE CASCADE, account INTEGER NOT NULL REFERENCES accounts(id),
  reason TEXT NOT NULL, created INTEGER NOT NULL, resolved INTEGER, PRIMARY KEY(no,account)
);
CREATE INDEX open_reports ON reports(no) WHERE resolved IS NULL;
CREATE TABLE notes(
  id INTEGER PRIMARY KEY, recipient INTEGER NOT NULL REFERENCES accounts(id), at INTEGER NOT NULL,
  kind TEXT NOT NULL CHECK(kind IN ('comment','reply','system')), no INTEGER, text TEXT, unread INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX inbox_order ON notes(recipient,id DESC);
CREATE INDEX unread ON notes(recipient) WHERE unread=1;
CREATE TABLE submissions(account INTEGER NOT NULL REFERENCES accounts(id), at INTEGER NOT NULL, fingerprint TEXT NOT NULL);
CREATE INDEX recent_submissions ON submissions(at);
CREATE INDEX submissions_by_user ON submissions(account);
CREATE VIEW profiles AS SELECT a.id AS uid,CAST(a.id AS TEXT) AS id,a.name,v.url AS avatar FROM accounts a LEFT JOIN avatars v ON a.id=v.account;
