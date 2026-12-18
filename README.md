# 🚗 오늘의 운전자·라이더 보드

운전자·배달 라이더를 위한 하루 시작 보드입니다. 세종·서울·대전의 오늘 주행 날씨와 라이더 필수템·핫딜(쿠팡파트너스), 유류비·배달 실수익 계산기를 한 페이지에 모았습니다.

- **라이브 사이트**: <https://changki525.github.io/rider-driver-board/>
- **저장소**: <https://github.com/changki525/rider-driver-board>
- 매일 **06:00 KST** GitHub Actions가 날씨를 자동 갱신해 `data/daily.json`에 커밋합니다.

## 구성

| 경로 | 역할 |
| --- | --- |
| `index.html` · `style.css` · `app.js` | 정적 프런트엔드 (빌드 단계 없음, GitHub Pages 루트 배포) |
| `data/daily.json` | 오늘 날짜(KST), 도시별 현재·최저·최고 기온, 강수확률, 주행 팁 — Actions가 자동 생성 |
| `data/deals.json` | 쿠팡파트너스 검증 상품 목록 (직접 편집) |
| `scripts/update_daily.py` | Open-Meteo 무료 API 호출 → `data/daily.json` 작성 |
| `.github/workflows/daily-update.yml` | 매일 06:00 KST(21:00 UTC) + 수동 실행 워크플로 |

## 핫딜 추가·수정 방법 (`data/deals.json`)

`items` 배열에 항목을 추가하거나 수정한 뒤 `main` 브랜치에 커밋·푸시하면 사이트에 바로 반영됩니다.

```json
{
  "id": "bullson-rainok-washer",
  "emoji": "🧴",
  "title": "불스원 Rain OK 에탄올 3in1 발수코팅 워셔액, 1.8L, 3개",
  "price": "10,590원",
  "badge": "로켓배송",
  "tag": "차량관리",
  "url": "https://link.coupang.com/a/jyy5faokto"
}
```

규칙:

1. `url`에는 **쿠팡파트너스에서 직접 발급받은 링크만** 넣습니다. 추측하거나 만들어 낸 링크는 넣지 않습니다.
2. `tag`는 `categories` 배열의 값 중 하나여야 필터에 잡힙니다. 새 카테고리를 쓰려면 `categories`에도 추가하세요.
3. `title`·`price`·`badge`는 쿠팡에서 확인한 문구를 그대로 적습니다. 가격은 바뀌므로 링크를 열어 재확인하세요.
4. `badge`가 없으면 빈 문자열(`""`)로 둡니다.
5. `id`는 항목마다 겹치지 않는 영문 소문자·하이픈 조합을 씁니다.

새 카테고리 추가 예시:

```json
"categories": ["전체", "차량관리", "겨울·배터리", "특가", "우천용품"]
```

## 날씨 자동 갱신

- 워크플로: `.github/workflows/daily-update.yml`
- 스케줄: `cron: '0 21 * * *'` → 21:00 UTC = **06:00 KST**
- 수동 실행: Actions 탭 → **Daily weather update** → **Run workflow**, 또는

  ```bash
  gh workflow run daily-update.yml -R changki525/rider-driver-board
  ```

- 직접 실행:

  ```bash
  python3 scripts/update_daily.py
  ```

  Open-Meteo 무료 API(키 불필요)에서 세종(36.48, 127.25)·서울(37.56, 126.97)·대전(36.35, 127.38) 날씨를 받아 `data/daily.json`을 갱신합니다. 기온·강수확률에 따라 빙판길·배터리·강풍 등 주의 팁이 자동으로 붙습니다.

## 로컬 미리보기

`fetch()`로 JSON을 읽으므로 `file://`로 열지 말고 정적 서버를 띄워 확인하세요.

```bash
python3 -m http.server 8000
# 브라우저에서 http://localhost:8000 열기
```

## 고지

이 포스팅은 쿠팡 파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.

날씨 데이터: [Open-Meteo](https://open-meteo.com/)
