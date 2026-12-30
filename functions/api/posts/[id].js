// 교체각 후기·질문 게시판 API — 글 삭제(DELETE /api/posts/:id)
// 본문 JSON { password } 의 해시를 저장된 "salt:hash" 와 대조해 일치할 때만 삭제합니다.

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

async function verifyPassword(password, stored) {
  if (typeof stored !== 'string') return false;
  const idx = stored.indexOf(':');
  if (idx <= 0) return false;
  const salt = stored.slice(0, idx);
  const expected = stored.slice(idx + 1);
  if (!salt || !expected) return false;
  const actual = await sha256Hex(`${salt}:${password}`);
  if (actual.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < actual.length; i++) {
    diff |= actual.charCodeAt(i) ^ expected.charCodeAt(i);
  }
  return diff === 0;
}

export async function onRequest(context) {
  const { request, env, params } = context;
  if (!env || !env.DB) {
    return json({ ok: false, error: '게시판 저장소가 연결되지 않았어요.' }, 500);
  }
  if (request.method !== 'DELETE') {
    return json({ ok: false, error: '허용되지 않은 요청 방법이에요.' }, 405);
  }

  const id = Number(params && params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return json({ ok: false, error: '잘못된 글 번호예요.' }, 400);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: '요청 형식이 올바르지 않아요.' }, 400);
  }
  const password = body && typeof body.password === 'string' ? body.password : '';
  if (!password) {
    return json({ ok: false, error: '삭제 비밀번호를 입력해 주세요.' }, 400);
  }

  try {
    const row = await env.DB.prepare('SELECT id, password_hash FROM posts WHERE id = ?')
      .bind(id)
      .first();
    if (!row) {
      return json({ ok: false, error: '이미 삭제되었거나 없는 글이에요.' }, 404);
    }

    const matched = await verifyPassword(password, row.password_hash);
    if (!matched) {
      return json({ ok: false, error: '비밀번호가 일치하지 않아요.' }, 403);
    }

    // v3.0: 답글(댓글)도 함께 삭제 (외래키 CASCADE 미적용 환경도 대비)
    try { await env.DB.prepare('DELETE FROM comments WHERE post_id = ?').bind(id).run(); } catch (e) {}
    await env.DB.prepare('DELETE FROM posts WHERE id = ?').bind(id).run();
    return json({ ok: true, id });
  } catch (err) {
    return json({ ok: false, error: '서버 오류가 발생했어요. 잠시 후 다시 시도해 주세요.' }, 500);
  }
}
