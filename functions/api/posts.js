// 교체각 후기·질문 게시판 API — 목록 조회(GET) / 글 작성(POST)
// Cloudflare Pages Functions + D1 (env.DB)
// 비밀번호는 랜덤 salt + SHA-256 해시("salt:hash")만 저장하고 절대 평문을 저장·반환하지 않습니다.

const KINDS = ['review', 'qna'];
const CATEGORIES = ['battery', 'tire', 'etc'];
const LIMITS = {
  item_label: 40,
  nickname: 16,
  body: 300,
  password_min: 4,
  password_max: 20,
};

const JSON_HEADERS = {
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'no-store',
};

function json(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: JSON_HEADERS });
}

const encoder = new TextEncoder();

function toHex(buffer) {
  return Array.from(new Uint8Array(buffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function sha256Hex(text) {
  return toHex(await crypto.subtle.digest('SHA-256', encoder.encode(text)));
}

async function hashPassword(password) {
  const saltBytes = crypto.getRandomValues(new Uint8Array(16));
  const salt = toHex(saltBytes);
  const hash = await sha256Hex(`${salt}:${password}`);
  return `${salt}:${hash}`;
}

function str(value) {
  return typeof value === 'string' ? value : '';
}

// char count in code points (이모지 포함 길이를 사람이 세는 글자 수와 맞춤)
function charLen(value) {
  return Array.from(value).length;
}

const SELECT_COLS = `id, kind, category, item_label, nickname, body,
  (SELECT COUNT(*) FROM comments c WHERE c.post_id = posts.id) AS comment_count,
  strftime('%Y-%m-%dT%H:%M:%SZ', created_at) AS created_at`;

async function handleGet(request, env) {
  const url = new URL(request.url);
  const kind = url.searchParams.get('kind') || 'all';
  const category = url.searchParams.get('category') || 'all';

  let limit = parseInt(url.searchParams.get('limit') || '30', 10);
  if (!Number.isFinite(limit)) limit = 30;
  limit = Math.min(50, Math.max(1, limit));

  if (kind !== 'all' && !KINDS.includes(kind)) {
    return json({ ok: false, error: '잘못된 조회 조건이에요.' }, 400);
  }
  if (category !== 'all' && !CATEGORIES.includes(category)) {
    return json({ ok: false, error: '잘못된 조회 조건이에요.' }, 400);
  }

  const where = [];
  const binds = [];
  if (kind !== 'all') {
    where.push('kind = ?');
    binds.push(kind);
  }
  if (category !== 'all') {
    where.push('category = ?');
    binds.push(category);
  }

  const sql = `SELECT ${SELECT_COLS} FROM posts
    ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
    ORDER BY id DESC
    LIMIT ?`;
  binds.push(limit);

  const { results } = await env.DB.prepare(sql).bind(...binds).all();
  return json({ ok: true, posts: results || [] });
}

async function handlePost(request, env) {
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: '요청 형식이 올바르지 않아요.' }, 400);
  }
  if (!body || typeof body !== 'object') {
    return json({ ok: false, error: '요청 형식이 올바르지 않아요.' }, 400);
  }

  // 허니팟: 사람에게는 보이지 않는 website 필드가 채워져 있으면 스팸으로 보고 저장하지 않음
  if (str(body.website).trim() !== '') {
    return json({ ok: true, spam: true }, 200);
  }

  const kind = str(body.kind).trim();
  const category = str(body.category).trim();
  const itemLabel = str(body.item_label).replace(/\s+/g, ' ').trim();
  const nickname = str(body.nickname).replace(/\s+/g, ' ').trim();
  const postBody = str(body.body).replace(/\r\n/g, '\n').trim();
  const password = str(body.password);

  if (!KINDS.includes(kind)) {
    return json({ ok: false, error: '후기 또는 질문을 선택해 주세요.' }, 400);
  }
  if (!CATEGORIES.includes(category)) {
    return json({ ok: false, error: '배터리·타이어·기타 중 분류를 선택해 주세요.' }, 400);
  }
  if (charLen(itemLabel) > LIMITS.item_label) {
    return json({ ok: false, error: `차종/제품은 ${LIMITS.item_label}자까지 입력할 수 있어요.` }, 400);
  }
  const nickLen = charLen(nickname);
  if (nickLen < 1 || nickLen > LIMITS.nickname) {
    return json({ ok: false, error: `닉네임은 1~${LIMITS.nickname}자로 입력해 주세요.` }, 400);
  }
  const bodyLen = charLen(postBody);
  if (bodyLen < 3 || bodyLen > LIMITS.body) {
    return json({ ok: false, error: `본문은 3~${LIMITS.body}자로 입력해 주세요.` }, 400);
  }
  const pwLen = charLen(password);
  if (pwLen < LIMITS.password_min || pwLen > LIMITS.password_max) {
    return json(
      { ok: false, error: `삭제 비밀번호는 ${LIMITS.password_min}~${LIMITS.password_max}자로 입력해 주세요.` },
      400
    );
  }

  const passwordHash = await hashPassword(password);
  const inserted = await env.DB.prepare(
    `INSERT INTO posts (kind, category, item_label, nickname, body, password_hash)
     VALUES (?, ?, ?, ?, ?, ?)`
  )
    .bind(kind, category, itemLabel, nickname, postBody, passwordHash)
    .run();

  const id = inserted && inserted.meta ? inserted.meta.last_row_id : null;
  if (!id) {
    return json({ ok: false, error: '저장에 실패했어요. 잠시 후 다시 시도해 주세요.' }, 500);
  }

  const post = await env.DB.prepare(`SELECT ${SELECT_COLS} FROM posts WHERE id = ?`)
    .bind(id)
    .first();

  return json({ ok: true, post }, 201);
}

export async function onRequest(context) {
  const { request, env } = context;
  if (!env || !env.DB) {
    return json({ ok: false, error: '게시판 저장소가 연결되지 않았어요.' }, 500);
  }
  try {
    if (request.method === 'GET') return await handleGet(request, env);
    if (request.method === 'POST') return await handlePost(request, env);
    return json({ ok: false, error: '허용되지 않은 요청 방법이에요.' }, 405);
  } catch (err) {
    return json({ ok: false, error: '서버 오류가 발생했어요. 잠시 후 다시 시도해 주세요.' }, 500);
  }
}
