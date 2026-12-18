#!/usr/bin/env python3
"""오늘의 주행·배달 날씨 데이터를 Open-Meteo에서 받아 data/daily.json으로 저장한다.

- 무료 Open-Meteo API (API 키 불필요)
- 대상: 세종(36.48, 127.25) · 서울(37.56, 126.97) · 대전(36.35, 127.38)
- GitHub Actions(`.github/workflows/daily-update.yml`)가 매일 06:00 KST(21:00 UTC)에 실행
- 로컬 실행: python3 scripts/update_daily.py
"""

from __future__ import annotations

import json
import sys
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

KST = timezone(timedelta(hours=9))
ROOT = Path(__file__).resolve().parent.parent
OUT_PATH = ROOT / "data" / "daily.json"

API_URL = "https://api.open-meteo.com/v1/forecast"

CITIES = [
    {"id": "sejong", "name": "세종", "latitude": 36.48, "longitude": 127.25},
    {"id": "seoul", "name": "서울", "latitude": 37.56, "longitude": 126.97},
    {"id": "daejeon", "name": "대전", "latitude": 36.35, "longitude": 127.38},
]

# WMO weather interpretation code -> (한글 설명, 이모지)
WMO = {
    0: ("맑음", "☀️"),
    1: ("대체로 맑음", "🌤️"),
    2: ("구름 조금", "⛅"),
    3: ("흐림", "☁️"),
    45: ("안개", "🌫️"),
    48: ("짙은 안개", "🌫️"),
    51: ("약한 이슬비", "🌦️"),
    53: ("이슬비", "🌦️"),
    55: ("강한 이슬비", "🌧️"),
    56: ("어는 이슬비", "🌨️"),
    57: ("어는 이슬비", "🌨️"),
    61: ("약한 비", "🌦️"),
    63: ("비", "🌧️"),
    65: ("강한 비", "🌧️"),
    66: ("어는 비", "🌨️"),
    67: ("어는 비", "🌨️"),
    71: ("약한 눈", "🌨️"),
    73: ("눈", "🌨️"),
    75: ("강한 눈", "❄️"),
    77: ("눈 알갱이", "❄️"),
    80: ("약한 소나기", "🌦️"),
    81: ("소나기", "🌧️"),
    82: ("강한 소나기", "⛈️"),
    85: ("눈 소나기", "🌨️"),
    86: ("강한 눈 소나기", "❄️"),
    95: ("천둥번개", "⛈️"),
    96: ("우박 동반 뇌우", "⛈️"),
    99: ("강한 우박 동반 뇌우", "⛈️"),
}

SNOW_CODES = {71, 73, 75, 77, 85, 86}
FREEZING_CODES = {56, 57, 66, 67}
RAIN_CODES = {51, 53, 55, 61, 63, 65, 80, 81, 82, 95, 96, 99}

RULE_PRIORITY = ["ice", "snow", "rain", "cold", "heat", "wind", "good"]

LEVEL_BY_RULE = {
    "ice": "danger",
    "snow": "danger",
    "rain": "warn",
    "cold": "warn",
    "heat": "warn",
    "wind": "warn",
    "good": "good",
}

SUMMARY_BY_RULE = {
    "ice": (
        "❄️ {names}, 빙판길·블랙아이스 주의",
        "아침 노면이 얼 수 있어요. 출발 전 유리 성에 제거, 감속·안전거리 2배, 이륜 라이더는 코너에서 더 천천히.",
    ),
    "snow": (
        "🌨️ {names}, 눈길 미끄럼 주의",
        "눈 예보가 있어요. 저단·천천히, 급제동 금지. 장거리는 출발 전 제설·교통 상황을 확인하세요.",
    ),
    "rain": (
        "🌧️ {names}, 비길 미끄럼·시야 주의",
        "비 소식이 있어요. 와이퍼·워셔액 점검, 제동거리 1.5배, 배달 가방 방수 커버를 챙기세요.",
    ),
    "cold": (
        "🔋 {names}, 영하권 배터리·시동 주의",
        "아침 최저기온이 0°C 아래까지 내려가요. 밤새 세워둔 차는 시동 전 실내등·히터를 끄고, 전동 스쿠터 배터리는 실내에 보관하세요.",
    ),
    "heat": (
        "🥵 {names}, 폭염·차량 과열 주의",
        "최고기온 33°C 이상. 냉각수·타이어 공기압을 점검하고 장거리 운행 시 1시간마다 휴식하세요.",
    ),
    "wind": (
        "💨 {names}, 강풍 주의",
        "돌풍이 강해요. 교량·고가도로에서 감속하고 이륜 라이더는 옆바람을 조심하세요.",
    ),
    "good": (
        "✅ 오늘은 세 지역 모두 주행하기 좋은 날",
        "세종·서울·대전 모두 큰 기상 위험이 없어요. 출발 전 타이어 공기압·워셔액만 점검하세요.",
    ),
}

WEEKDAYS_KO = "월화수목금토일"


def fnum(value, default: float = 0.0) -> float:
    try:
        if value is None:
            return default
        return float(value)
    except (TypeError, ValueError):
        return default


def to_int(value, default: int = 0) -> int:
    try:
        if value is None:
            return default
        return int(round(float(value)))
    except (TypeError, ValueError):
        return default


def round1(value: float) -> float:
    return round(float(value) + 0.0, 1)


def weather_label(code: int) -> tuple[str, str]:
    return WMO.get(int(code), ("날씨 정보 없음", "🌡️"))


def build_api_url() -> str:
    params = {
        "latitude": ",".join(str(c["latitude"]) for c in CITIES),
        "longitude": ",".join(str(c["longitude"]) for c in CITIES),
        "current": ",".join(
            [
                "temperature_2m",
                "apparent_temperature",
                "relative_humidity_2m",
                "precipitation",
                "weather_code",
                "wind_speed_10m",
                "wind_gusts_10m",
            ]
        ),
        "daily": ",".join(
            [
                "temperature_2m_max",
                "temperature_2m_min",
                "precipitation_probability_max",
                "precipitation_sum",
                "weather_code",
                "wind_speed_10m_max",
                "wind_gusts_10m_max",
            ]
        ),
        "timezone": "Asia/Seoul",
        "forecast_days": "1",
    }
    return API_URL + "?" + urllib.parse.urlencode(params)


def fetch_weather() -> list[dict]:
    request = urllib.request.Request(
        build_api_url(),
        headers={
            "User-Agent": "rider-driver-board/1.0 (github.com/changki525/rider-driver-board)",
            "Accept": "application/json",
        },
    )
    with urllib.request.urlopen(request, timeout=25) as response:
        raw = json.loads(response.read().decode("utf-8"))
    if isinstance(raw, dict):
        raw = [raw]
    if not isinstance(raw, list) or len(raw) != len(CITIES):
        raise ValueError(f"Open-Meteo 응답 형식이 예상과 다릅니다: {type(raw).__name__}")
    return raw


def evaluate_city(current: dict, today: dict) -> dict:
    cur_temp = round1(fnum(current.get("temperature_2m")))
    cur_feels = round1(fnum(current.get("apparent_temperature"), cur_temp))
    cur_code = to_int(current.get("weather_code"))
    cur_precip = fnum(current.get("precipitation"))
    cur_wind = fnum(current.get("wind_speed_10m"))
    cur_gust = fnum(current.get("wind_gusts_10m"))

    tmin = fnum(today.get("temperature_2m_min"))
    tmax = fnum(today.get("temperature_2m_max"))
    pop = to_int(today.get("precipitation_probability_max"))
    psum = fnum(today.get("precipitation_sum"))
    day_code = to_int(today.get("weather_code"))
    gust_max = fnum(today.get("wind_gusts_10m_max"), cur_gust)
    wind_max = fnum(today.get("wind_speed_10m_max"), cur_wind)

    peak_gust = max(cur_gust, gust_max)
    cur_text, cur_icon = weather_label(cur_code)
    day_text, day_icon = weather_label(day_code)

    icy = (
        tmin <= -4.0
        or day_code in FREEZING_CODES
        or cur_code in FREEZING_CODES
        or (tmin <= 0.5 and (pop >= 30 or psum >= 0.1))
        or (day_code in SNOW_CODES and tmax <= 2.0)
    )
    snowy = (
        day_code in SNOW_CODES
        or cur_code in SNOW_CODES
        or (psum >= 0.5 and tmax <= 1.0)
        or (pop >= 60 and tmax <= 1.0)
    )
    rainy = (
        day_code in RAIN_CODES
        or cur_code in RAIN_CODES
        or pop >= 60
        or psum >= 1.0
        or cur_precip > 0
    )
    cold = tmin <= 0.0 or cur_feels <= 0.0
    hot = tmax >= 33.0 or cur_feels >= 33.0
    windy = peak_gust >= 50.0 or wind_max >= 35.0

    if icy:
        rule = "ice"
        headline = "❄️ 빙판길·블랙아이스 주의"
        tip = (
            f"최저 {tmin:.1f}°C로 노면이 얼 수 있어요. 출발 전 유리 성에를 완전히 제거하고 "
            "감속·안전거리 2배를 지키세요. 이륜 라이더는 교량·터널 입구·코너에서 특히 천천히."
        )
    elif snowy:
        rule = "snow"
        headline = "🌨️ 눈길 미끄럼 주의"
        tip = (
            f"눈 소식이 있어요(강수확률 {pop}%). 출발 전 와이퍼를 올리고 저단으로 천천히, "
            "급제동·급핸들은 금물입니다. 배달 가방에는 방수 커버를 챙기세요."
        )
    elif rainy:
        rule = "rain"
        headline = "🌧️ 비길 미끄럼·시야 주의"
        tip = (
            f"강수확률 {pop}% · 예상 강수 {psum:.1f}mm. 와이퍼·워셔액을 점검하고 제동거리가 "
            "1.5배 길어지니 평소보다 천천히. 배달 음식 방수 가방을 챙기세요."
        )
    elif cold:
        rule = "cold"
        headline = "🔋 영하권 배터리·시동 주의" if tmin <= 0.0 else "🔋 냉기 배터리·시동 주의"
        tip = (
            f"최저 {tmin:.1f}°C · 체감 {cur_feels:.1f}°C. 출발 전 실내등·히터를 끄고 시동을 걸고, "
            "오래된 배터리는 점검하세요. 전동 스쿠터·전기차는 주차 중 배터리 소모가 커요."
        )
    elif hot:
        rule = "heat"
        headline = "🥵 폭염·차량 과열 주의"
        tip = (
            f"최고 {tmax:.1f}°C. 냉각수·타이어 공기압을 점검하고, 장거리 운행·배달 중에는 "
            "1시간마다 그늘에서 쉬세요. 차량 내부 온도에 주의하세요."
        )
    elif windy:
        rule = "wind"
        headline = "💨 강풍 주의"
        tip = (
            f"돌풍이 최대 {peak_gust:.0f}km/h까지 불어요. 교량·고가도로에서 속도를 줄이고, "
            "이륜 라이더는 옆바람에 대비해 두 손으로 핸들을 단단히 잡으세요."
        )
    else:
        rule = "good"
        headline = f"{day_icon} 주행하기 좋은 날"
        tip = (
            f"최저 {tmin:.1f}°C · 최고 {tmax:.1f}°C · 강수확률 {pop}%. "
            "출발 전 타이어 공기압과 워셔액만 점검하면 무난한 주행·배달 날이에요."
        )

    return {
        "current": {
            "temperature": cur_temp,
            "apparent_temperature": cur_feels,
            "humidity": to_int(current.get("relative_humidity_2m")),
            "precipitation": round1(cur_precip),
            "wind_speed": round1(cur_wind),
            "wind_gusts": round1(cur_gust),
            "weather_code": cur_code,
            "weather_text": cur_text,
            "weather_icon": cur_icon,
        },
        "today": {
            "temp_min": round1(tmin),
            "temp_max": round1(tmax),
            "precipitation_probability_max": pop,
            "precipitation_sum": round1(psum),
            "weather_code": day_code,
            "weather_text": day_text,
            "weather_icon": day_icon,
            "wind_speed_max": round1(wind_max),
            "wind_gusts_max": round1(gust_max),
        },
        "rule": rule,
        "level": LEVEL_BY_RULE[rule],
        "headline": headline,
        "tip": tip,
    }


def build_summary(cities_out: list[dict]) -> dict:
    for rule in RULE_PRIORITY:
        names = [c["name"] for c in cities_out if c["rule"] == rule]
        if names:
            headline_tpl, tip_tpl = SUMMARY_BY_RULE[rule]
            joined = "·".join(names)
            return {
                "rule": rule,
                "level": LEVEL_BY_RULE[rule],
                "headline": headline_tpl.format(names=joined),
                "tip": tip_tpl,
                "cities": names,
            }
    # 도달하지 않지만 방어적으로 처리
    return {
        "rule": "good",
        "level": "good",
        "headline": SUMMARY_BY_RULE["good"][0],
        "tip": SUMMARY_BY_RULE["good"][1],
        "cities": [c["name"] for c in cities_out],
    }


def main() -> int:
    now_utc = datetime.now(timezone.utc)
    now_kst = now_utc.astimezone(KST)

    try:
        responses = fetch_weather()
    except (urllib.error.URLError, TimeoutError, ValueError, json.JSONDecodeError) as exc:
        print(f"[update_daily] 날씨 데이터 요청 실패: {exc}", file=sys.stderr)
        return 1

    cities_out: list[dict] = []
    weather_day = None

    for city, resp in zip(CITIES, responses):
        current = resp.get("current") or {}
        daily = resp.get("daily") or {}
        if not current or not daily:
            print(f"[update_daily] {city['name']} 응답에 current/daily가 없습니다.", file=sys.stderr)
            return 1

        if weather_day is None:
            times = daily.get("time") or []
            if times and isinstance(times[0], str):
                weather_day = times[0]

        today = {
            "temperature_2m_min": (daily.get("temperature_2m_min") or [None])[0],
            "temperature_2m_max": (daily.get("temperature_2m_max") or [None])[0],
            "precipitation_probability_max": (daily.get("precipitation_probability_max") or [None])[0],
            "precipitation_sum": (daily.get("precipitation_sum") or [None])[0],
            "weather_code": (daily.get("weather_code") or [None])[0],
            "wind_speed_10m_max": (daily.get("wind_speed_10m_max") or [None])[0],
            "wind_gusts_10m_max": (daily.get("wind_gusts_10m_max") or [None])[0],
        }

        evaluated = evaluate_city(current, today)
        cities_out.append(
            {
                "id": city["id"],
                "name": city["name"],
                "latitude": city["latitude"],
                "longitude": city["longitude"],
                **evaluated,
            }
        )

    if weather_day:
        try:
            day_obj = datetime.strptime(weather_day, "%Y-%m-%d").date()
        except ValueError:
            day_obj = now_kst.date()
    else:
        day_obj = now_kst.date()

    date_str = day_obj.strftime("%Y-%m-%d")
    weekday = WEEKDAYS_KO[day_obj.weekday()]
    date_label = f"{day_obj.year}년 {day_obj.month}월 {day_obj.day}일 ({weekday})"

    summary = build_summary(cities_out)

    payload = {
        "date": date_str,
        "date_label": date_label,
        "weekday": weekday,
        "generated_at": now_utc.strftime("%Y-%m-%dT%H:%M:%SZ"),
        "generated_at_kst": now_kst.strftime("%Y-%m-%d %H:%M KST"),
        "source": "Open-Meteo",
        "source_url": "https://open-meteo.com/",
        "cities": cities_out,
        "summary": summary,
    }

    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    tmp_path = OUT_PATH.with_suffix(".json.tmp")
    tmp_path.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    tmp_path.replace(OUT_PATH)

    print(f"[update_daily] {date_label} 데이터 갱신 완료 → {OUT_PATH.relative_to(ROOT)}")
    print(f"[update_daily] 요약: {summary['headline']}")
    for c in cities_out:
        cur = c["current"]
        today = c["today"]
        print(
            f"[update_daily] {c['name']}: {cur['temperature']}°C (체감 {cur['apparent_temperature']}°C) · "
            f"최저 {today['temp_min']}°C · 최고 {today['temp_max']}°C · "
            f"강수확률 {today['precipitation_probability_max']}% → {c['headline']}"
        )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
