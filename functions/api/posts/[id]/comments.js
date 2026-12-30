// 교체각 후기·질문 게시판 — 답글(댓글) API: 목록(GET) / 작성(POST)  /api/posts/:id/comments
// - 비밀번호는 랜덤 salt + SHA-256("salt:hash")만 저장 (posts.js와 동일, 평문 저장·반환 없음)
// - adminKey가 env.ADMIN_KEY와 상수 시간 비교로 일치할 때만 is_admin=1 · 닉네임 '교체각 운영자' 강제
// - env.ADMIN_KEY가 설정되지 않았으면 운영자 모드는 항상 403 (키 하드코딩 없음)

const LIMITS = {
  nickname: 16,
  body_min: 2,
  body_max: 250,
  password_min: 4,
  password_max: 20,
};
const ADMIN_NICK = '교체각 운영자';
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

// 길이 차이까지 드러나지 않도록 SHA-256 다이제스트(같은 길이)를 상수 시간으로 비교
async function constantTimeEqual(a, b) {
  const [ha, hb] = await Promise.all([sha256Hex(String(a)), sha256Hex(String(b))]);
  if (ha.length !== hb.length) return false;
  let diff = 0;
  for (let i = 0; i < ha.length; i++) diff |= ha.charCodeAt(i) ^ hb.charCodeAt(i);
  return diff === 0;
}

function str(value) {
  return typeof value === 'string' ? value : '';
}

function charLen(value) {
  return Array.from(value).length;
}

const SELECT_COLS = `id, post_id, nickname, body, is_admin,
  strftime('%Y-%m-%dT%H:%M:%SZ', created_at) AS created_at`;

async function handleGet(env, postId) {
  const post = await env.DB.prepare('SELECT id FROM posts WHERE id = ?').bind(postId).first();
  if (!post) {
    return json({ ok: false, error: '이미 삭제되었거나 없는 글이에요.' }, 404);
  }
  const { results } = await env.DB.prepare(
    `SELECT ${SELECT_COLS} FROM comments WHERE post_id = ? ORDER BY created_at ASC, id ASC`
  )
    .bind(postId)
    .all();
  return json({ ok: true, comments: results || [] });
}

async function handlePost(request, env, postId) {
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

  const post = await env.DB.prepare('SELECT id FROM posts WHERE id = ?').bind(postId).first();
  if (!post) {
    return json({ ok: false, error: '이미 삭제되었거나 없는 글이에요.' }, 404);
  }

  // 운영자 모드 — ADMIN_KEY 환경변수가 없으면 항상 거부 (하드코딩 비밀번호 없음)
  const adminKey = str(body.adminKey);
  let isAdmin = false;
  if (adminKey !== '') {
    const envKey = str(env.ADMIN_KEY);
    if (envKey === '') {
      return json({ ok: false, error: '운영자 모드가 설정되지 않았어요.' }, 403);
    }
    const matched = await constantTimeEqual(adminKey, envKey);
    if (!matched) {
      return json({ ok: false, error: '운영자 키가 일치하지 않아요.' }, 403);
    }
    isAdmin = true;
  }

  const nickname = isAdmin ? ADMIN_NICK : str(body.nickname).replace(/\s+/g, ' ').trim();
  const commentBody = str(body.body).replace(/\r\n/g, '\n').trim();
  const password = str(body.password);

  const nickLen = charLen(nickname);
  if (nickLen < 1 || nickLen > LIMITS.nickname) {
    return json({ ok: false, error: `닉네임은 1~${LIMITS.nickname}자로 입력해 주세요.` }, 400);
  }
  const bodyLen = charLen(commentBody);
  if (bodyLen < LIMITS.body_min || bodyLen > LIMITS.body_max) {
    return json({ ok: false, error: `답글은 ${LIMITS.body_min}~${LIMITS.body_max}자로 입력해 주세요.` }, 400);
  }
  const pwLen = charLen(password);
  if (pwLen < LIMITS.password_min || pwLen > LIMITS.password_max) {
    return json({ ok: false, error: `삭제 비밀번호는 ${LIMITS.password_min}~${LIMITS.password_max}자로 입력해 주세요.` }, 400);
  }

  const passwordHash = await hashPassword(password);
  const inserted = await env.DB.prepare(
    `INSERT INTO comments (post_id, nickname, body, is_admin, password_hash)
     VALUES (?, ?, ?, ?, ?)`
  )
    .bind(postId, nickname, commentBody, isAdmin ? 1 : 0, passwordHash)
    .run();

  const id = inserted && inserted.meta ? inserted.meta.last_row_id : null;
  if (!id) {
    return json({ ok: false, error: '저장에 실패했어요. 잠시 후 다시 시도해 주세요.' }, 500);
  }

  const comment = await env.DB.prepare(`SELECT ${SELECT_COLS} FROM comments WHERE id = ?`).bind(id).first();
  return json({ ok: true, comment }, 201);
}

export async function onRequest(context) {
  const { request, env, params } = context;
  if (!env || !env.DB) {
    return json({ ok: false, error: '게시판 저장소가 연결되지 않았어요.' }, 500);
  }
  const postId = Number(params && params.id);
  if (!Number.isInteger(postId) || postId <= 0) {
    return json({ ok: false, error: '잘못된 글 번호예요.' }, 400);
  }
  try {
    if (request.method === 'GET') return await handleGet(env, postId);
    if (request.method === 'POST') return await handlePost(request, env, postId);
    return json({ ok: false, error: '허용되지 않은 요청 방법이에요.' }, 405);
  } catch (err) {
    return json({ ok: false, error: '서버 오류가 발생했어요. 잠시 후 다시 시도해 주세요.' }, 500);
  }
}
