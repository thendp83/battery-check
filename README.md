# 교체각 — Cloudflare Pages + D1 게시판

차종·규격별 자동차 배터리 **실결제 최저가**와 타이어 **4본 실결제 가격**을 각 재보는 무료 웹툴 **교체각 V2.3**의 Cloudflare Pages 배포판입니다.
원본 정적 사이트(`https://thendp83.github.io/battery-check/`)는 그대로 두고, 이 저장소는 **`https://gyochegak.pages.dev/`** 전용입니다.

## 구성

- `index.html` — 교체각 V2.3 + **`후기·질문` 탭** (상단 `[배터리 | 타이어 | 후기·질문 | 가이드]` 4탭). 원본과 같은 디자인 시스템·계산 로직 그대로.
- `hero-battery.jpg`, `og-image.png`, `favicon.svg`, `favicon.png` — 원본과 동일한 정적 자산.
- `functions/api/posts.js` — Pages Functions: `GET /api/posts?kind=all|review|qna&category=all|battery|tire|etc&limit=30` (최신순 목록), `POST /api/posts` (글 작성, 허니팟 `website` 차단).
- `functions/api/posts/[id].js` — `DELETE /api/posts/:id` 본문 `{ "password": "..." }` 검증 후 삭제(불일치 403, 없음 404).
- `schema.sql` — D1 테이블 `posts` + 인덱스.
- `wrangler.toml` — Pages 프로젝트 이름(`gyochegak`), 출력 폴더(`.`), D1 바인딩(`DB` → `gyochegak-db`).

## 보안

- 비밀번호는 **랜덤 16바이트 salt + SHA-256 해시**(`salt:hash`)만 D1에 저장하고 평문은 저장·반환하지 않습니다. 삭제 검증은 상수 시간 비교. (Web Crypto API `crypto.subtle.digest`)
- 목록 응답은 `id, kind, category, item_label, nickname, body, created_at`만 반환 (`password_hash` 제외).
- 프론트엔드는 모든 사용자 입력을 `textContent`로만 렌더링합니다 (`innerHTML`에 원문 삽입 없음).
- 허니팟 필드 `website`가 채워지면 저장하지 않고 가짜 성공(200)을 반환합니다.

## 배포

Cloudflare Pages 프로젝트 **`gyochegak`** 은 GitHub `thendp83/battery-check` 저장소의 **`cloudflare-pages` 브랜치**(이 폴더 내용, 고아 브랜치)와 Git 연동되어 있습니다. `cloudflare-pages` 브랜치에 푸시하면 자동 배포되고, 원본 GitHub Pages(`main` 브랜치)는 그대로 유지됩니다.

- 라이브: https://gyochegak.pages.dev/
- D1 데이터베이스: `gyochegak-db` (`34235757-666e-4414-9c38-ea1555b17865`), 바인딩 이름 `DB` (wrangler.toml에 정의, 대시보드 Bindings에 표시)
- Cloudflare Web Analytics: 프로젝트 Metrics에서 활성화됨(배포본 HTML에 `static.cloudflareinsights.com/beacon.min.js` 자동 주입)

wrangler를 쓰는 경우 (Direct Upload로 덮어쓰려면 먼저 Git 연동을 끊어야 함):

```bash
wrangler d1 execute gyochegak-db --remote --file=schema.sql
wrangler pages deploy . --project-name=gyochegak
```
