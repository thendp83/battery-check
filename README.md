# 교체각 — Cloudflare Pages + D1 게시판

차종·규격별 자동차 배터리 **실결제 최저가**와 타이어 **4본 실결제 가격**을 각 재보는 무료 웹툴 **교체각 V3.0**의 Cloudflare Pages 배포판입니다.
원본 정적 사이트(`https://thendp83.github.io/battery-check/`)는 그대로 두고, 이 저장소는 **`https://gyochegak.pages.dev/`** 전용입니다.

## 구성

- `index.html` — 교체각 **V3.0** (배터리 **138종** · 19개 제조사, 타이어 36종) + 상단 `[배터리 | 타이어 | 후기·질문 | 가이드]` 4탭.
  - **배터리**: BMW 5시리즈 G60(AGM70·48V MHEV, 12V 70Ah 전 트림 공통) 추가(138종), BMW Z4(G29 · AGM80·AGM95), 미니 컨트리맨 R60(AGM70)·F60(AGM80), `다나와·네이버` 판매처 비교 줄, 뉴/올 뉴 카렌스.
  - **타이어 V3.0**: 타이어 탭 자체 검색창(차종·사이즈 자동완성), 빠른 선택 칩, 세대 → 휠인치/트림(4본 동일 · 2+2 스태거드) 선택, `선택 규격` 요약 칩 + `호환 차종`, 실가격 없는 규격은 **참고가 배너 + 대표 사이즈 참고가**로 정직하게 표시, 카드별 `호환 대표 차종` 배지. 내장 데이터 `const TIRE_FIT`(인기 26종 · 38세대 · 127트림 · 56사이즈, 2026-12-31 조사). **215/55R18** 대표 6종 실가격(트랙스 U200 LTZ·코나 SX2·셀토스 SP3·XM3 18인치 공통) + 쉐보레 트랙스 U200·트랙스 크로스오버(2023~) 차종 매핑 추가. **245/45R19** 동일 4본 실가격 23종 추가(2026-12-31, 다나와·에누리 최저가, 2+2 전륜 3종 단가 재검증).
  - **후기·질문**: 게시판 + 답글(댓글), `교체각 운영자` 파란 `운영자` 배지, 목록 `↻ 새로고침` 버튼. 탭 전환 시 URL 해시(`#battery` · `#tire` · `#board` · `#guide`)를 `history.replaceState`로 동기화해 새로고침해도 그 탭을 유지(`#board`는 최신 `/api/posts` 자동 재조회).
- `hero-battery.jpg`, `og-image.png`(V3.0 · ?v=3-138-36), `favicon.svg`, `favicon.png` — 정적 자산.
- `functions/api/posts.js` — `GET /api/posts?kind=all|review|qna&category=all|battery|tire|etc&limit=30` (최신순, `comment_count` 포함), `POST /api/posts` (글 작성, 허니팟 `website` 차단).
- `functions/api/posts/[id].js` — `DELETE /api/posts/:id` 본문 `{ "password": "..." }` 검증 후 글·답글 함께 삭제(불일치 403, 없음 404).
- `functions/api/posts/[id]/comments.js` — `GET /api/posts/:id/comments` (오래된 순, `password_hash` 제외, `is_admin` 포함), `POST /api/posts/:id/comments` `{ nickname, body, password, adminKey?, website? }`.
  - 닉네임 1~16자 · 본문 2~250자 · 비밀번호 4~20자.
  - `adminKey`가 있고 `env.ADMIN_KEY`가 설정돼 있으며 **상수 시간 비교**로 일치할 때만 `is_admin = 1`, `nickname = '교체각 운영자'` 강제. `ADMIN_KEY` 미설정·불일치 시 403 (하드코딩 비밀번호 없음).
- `functions/api/comments/[id].js` — `DELETE /api/comments/:id` 본문 `{ password?, adminKey? }`. 비밀번호 일치 또는 일치하는 `adminKey`일 때만 삭제(불일치 403).
- `schema.sql` — D1 테이블 `posts`, `comments` + 인덱스.
- `wrangler.toml` — Pages 프로젝트 이름(`gyochegak`), 출력 폴더(`.`), D1 바인딩(`DB` → `gyochegak-db`).

## 보안

- 비밀번호는 **랜덤 16바이트 salt + SHA-256 해시**(`salt:hash`)만 D1에 저장하고 평문은 저장·반환하지 않습니다. 삭제 검증은 상수 시간 비교.
- 운영자 키(`ADMIN_KEY`)는 Cloudflare Pages 환경변수(암호화)로만 관리하며 저장소·코드에 없습니다. 미설정 시 운영자 모드는 항상 403.
- 목록 응답은 `password_hash`를 제외합니다.
- 프론트엔드는 모든 사용자 입력(글·답글·닉네임)을 `textContent`로만 렌더링합니다 (`innerHTML`에 원문 삽입 없음).
- 허니팟 필드 `website`가 채워지면 저장하지 않고 가짜 성공(200)을 반환합니다.

## 배포

Cloudflare Pages 프로젝트 **`gyochegak`** 은 GitHub `thendp83/battery-check` 저장소의 **`cloudflare-pages` 브랜치**(이 폴더 내용, 고아 브랜치)와 Git 연동되어 있습니다. `cloudflare-pages` 브랜치에 푸시하면 자동 배포되고, 원본 GitHub Pages(`main` 브랜치)는 그대로 유지됩니다.

- 라이브: https://gyochegak.pages.dev/
- D1 데이터베이스: `gyochegak-db` (`34235757-666e-4414-9c38-ea1555b17865`), 바인딩 이름 `DB` (wrangler.toml에 정의, 대시보드 Bindings에 표시)
- Cloudflare Web Analytics: 프로젝트 Metrics에서 활성화됨(배포본 HTML에 `static.cloudflareinsights.com/beacon.min.js` 자동 주입)
- 환경변수: `ADMIN_KEY`(암호화) — 미설정이면 운영자 모드 비활성(403).

wrangler를 쓰는 경우 (Direct Upload로 덮어쓰려면 먼저 Git 연동을 끊어야 함):

```bash
wrangler d1 execute gyochegak-db --remote --file=schema.sql
wrangler pages deploy . --project-name=gyochegak
```
