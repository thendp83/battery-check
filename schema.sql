-- 교체각 후기·질문 게시판 D1 스키마 (gyochegak-db)
-- 비밀번호는 평문을 저장하지 않고 Web Crypto(SHA-256 + 랜덤 salt) 해시만 "salt:hash" 형태로 보관합니다.
CREATE TABLE IF NOT EXISTS posts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL CHECK(kind IN ('review', 'qna')),
  category TEXT NOT NULL CHECK(category IN ('battery', 'tire', 'etc')),
  item_label TEXT DEFAULT '',
  nickname TEXT NOT NULL,
  body TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_posts_created_at ON posts(created_at DESC);

-- v3.0: 게시판 답글(댓글) + 운영자 배지
CREATE TABLE IF NOT EXISTS comments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  post_id INTEGER NOT NULL,
  nickname TEXT NOT NULL,
  body TEXT NOT NULL,
  is_admin INTEGER NOT NULL DEFAULT 0,
  password_hash TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_comments_post_id ON comments(post_id, created_at ASC);
