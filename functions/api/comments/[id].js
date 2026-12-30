// 교체각 후기·질문 게시판 — 답글 삭제 (DELETE /api/comments/:id)
// 본문 JSON { password?, adminKey? } — 삭제 비밀번호가 일치하거나,
// env.ADMIN_KEY가 설정돼 있고 adminKey가 상수 시간 비교로 일치할 때만 삭제합니다.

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

async function constantTimeEqual(a, b) {
  const [ha, hb] = await Promise.all([sha256Hex(String(a)), sha256Hex(String(b))]);
  if (ha.length !== hb.length) return false;
  let diff = 0;
  for (let i = 0; i < ha.length; i++) diff |= ha.charCodeAt(i) ^ hb.charCodeAt(i);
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
    return json({ ok: false, error: '잘못된 답글 번호예요.' }, 400);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: '요청 형식이 올바르지 않아요.' }, 400);
  }
  const password = body && typeof body.password === 'string' ? body.password : '';
  const adminKey = body && typeof body.adminKey === 'string' ? body.adminKey : '';
  if (!password && !adminKey) {
    return json({ ok: false, error: '삭제 비밀번호를 입력해 주세요.' }, 400);
  }

  try {
    const row = await env.DB.prepare('SELECT id, post_id, password_hash FROM comments WHERE id = ?')
      .bind(id)
      .first();
    if (!row) {
      return json({ ok: false, error: '이미 삭제되었거나 없는 답글이에요.' }, 404);
    }

    let allowed = false;
    if (adminKey !== '') {
      const envKey = typeof env.ADMIN_KEY === 'string' ? env.ADMIN_KEY : '';
      if (envKey !== '' && (await constantTimeEqual(adminKey, envKey))) allowed = true;
    }
    if (!allowed && password !== '') {
      allowed = await verifyPassword(password, row.password_hash);
    }
    if (!allowed) {
      return json(
        { ok: false, error: password ? '비밀번호가 일치하지 않아요.' : '운영자 키가 일치하지 않아요.' },
        403
      );
    }

    await env.DB.prepare('DELETE FROM comments WHERE id = ?').bind(id).run();
    return json({ ok: true, id, post_id: row.post_id });
  } catch (err) {
    return json({ ok: false, error: '서버 오류가 발생했어요. 잠시 후 다시 시도해 주세요.' }, 500);
  }
}
