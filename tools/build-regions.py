"""Build the compact Chinese province/city/county index used by the weather panel.

Input files come from AreaCity-JsSpider-StatsGov release 2025.251231.260403:
  - ok_data_level3.csv (names and pinyin)
  - ok_geo.csv (administrative hierarchy and center coordinates)

Only division names, hierarchy, pinyin and center points are kept; boundary
polygons are discarded. Source: https://github.com/xiangyuecn/AreaCity-JsSpider-StatsGov
"""

from __future__ import annotations

import argparse
import csv
import json
import sys
from collections import Counter
from datetime import date
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
SOURCE_VERSION = "2025.251231.260403"
SOURCE_PUBLISHED = "2026-04-03"
SOURCE_URL = "https://github.com/xiangyuecn/AreaCity-JsSpider-StatsGov"


def read_pinyin(path: Path) -> dict[tuple[str, str], str]:
    result: dict[tuple[str, str], str] = {}
    with path.open("r", encoding="utf-8-sig", newline="") as handle:
        reader = csv.DictReader(handle)
        for row in reader:
            result[(str(row["id"]).strip(), str(row["deep"]).strip())] = str(row.get("pinyin") or "").strip()
    return result


def read_geo(path: Path, pinyin: dict[tuple[str, str], str]) -> tuple[list[dict], Counter, int]:
    unique: dict[str, dict] = {}
    skipped_missing_geo = 0
    with path.open("r", encoding="utf-8-sig", newline="") as handle:
        reader = csv.DictReader(handle)
        for row in reader:
            deep = str(row.get("deep") or "").strip()
            if deep not in {"0", "1", "2"}:
                continue
            region_id = str(row.get("id") or "").strip()
            name = str(row.get("name") or "").strip()
            parts = [part for part in str(row.get("ext_path") or "").split(" ") if part]
            geo = str(row.get("geo") or "").strip().split()
            if len(geo) != 2:
                skipped_missing_geo += 1
                continue
            try:
                longitude = round(float(geo[0]), 6)
                latitude = round(float(geo[1]), 6)
            except ValueError:
                continue
            if deep == "0":
                level = "province"
                code = region_id.zfill(2) + "0000"
                province = name
                city = ""
            elif deep == "1":
                if len(region_id) >= 6:
                    # 省直辖县级市 / 林区等由源数据放在第 1 层，这里按县级处理。
                    level = "county"
                    code = region_id.zfill(6)
                    province = parts[0] if parts else ""
                    city = ""
                else:
                    level = "city"
                    code = region_id.zfill(4) + "00"
                    province = parts[0] if parts else name
                    city = name
            else:
                if len(region_id) != 6:
                    # 省直辖县级市在源数据中还会生成 9 位 id 的重复县级节点，跳过。
                    continue
                level = "county"
                code = region_id.zfill(6)
                province = parts[0] if parts else ""
                city = parts[1] if len(parts) >= 3 else ""
            item = {
                "code": code,
                "name": name,
                "level": level,
                "province": province,
                "city": city,
                "pinyin": pinyin.get((region_id, deep), ""),
                "lat": latitude,
                "lon": longitude,
            }
            previous = unique.get(code)
            # 香港/澳门及不设区的地级市在源数据中同时有市级、县级重复节点，保留市级。
            if previous is None or (previous["level"] != "city" and level == "city"):
                unique[code] = item
    order = {"province": 0, "city": 1, "county": 2}
    regions = sorted(unique.values(), key=lambda item: (order[item["level"]], item["code"]))
    counts = Counter(item["level"] for item in regions)
    return regions, counts, skipped_missing_geo


def write_json(path: Path, meta: dict, regions: list[dict]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8", newline="\n") as handle:
        handle.write("{\n")
        handle.write('  "meta": ' + json.dumps(meta, ensure_ascii=False, separators=(",", ":")) + ",\n")
        handle.write('  "regions": [\n')
        for index, region in enumerate(regions):
            comma = "," if index + 1 < len(regions) else ""
            handle.write("    " + json.dumps(region, ensure_ascii=False, separators=(",", ":")) + comma + "\n")
        handle.write("  ]\n}\n")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--geo", type=Path, default=ROOT / "build" / "datasource" / "geo-extracted" / "ok_geo.csv")
    parser.add_argument("--areas", type=Path, default=ROOT / "build" / "datasource" / "extracted" / "ok_data_level3.csv")
    parser.add_argument("--project", type=Path, default=ROOT)
    args = parser.parse_args()
    csv.field_size_limit(2_000_000_000)
    if not args.geo.exists() or not args.areas.exists():
        raise SystemExit("缺少 AreaCity 源文件。请先下载并解压 2025.251231.260403 版本的 ok_data_level3-4.csv.7z 与 ok_geo.csv.7z。")

    pinyin = read_pinyin(args.areas)
    regions, counts, skipped_missing_geo = read_geo(args.geo, pinyin)
    meta = {
        "title": "中国省市区县行政区索引",
        "source": "xiangyuecn/AreaCity-JsSpider-StatsGov",
        "sourceUrl": SOURCE_URL,
        "sourceVersion": SOURCE_VERSION,
        "sourcePublished": SOURCE_PUBLISHED,
        "license": "MIT",
        "generatedOn": date.today().isoformat(),
        "counts": {
            "province": counts.get("province", 0),
            "city": counts.get("city", 0),
            "county": counts.get("county", 0),
            "total": len(regions),
        },
        "skippedMissingGeo": skipped_missing_geo,
        "note": "省、市、县名称、层级、拼音与中心点坐标；不含边界多边形。源数据中台湾省下级行政区缺少中心坐标，未纳入索引，仅保留台湾省级中心点。坐标仅用于天气定位与最近县匹配。",
    }
    json_path = args.project / "src" / "data" / "china-regions.json"
    write_json(json_path, meta, regions)

    template_path = args.project / "tools" / "regions-runtime.template.js"
    template = template_path.read_text(encoding="utf-8")
    if "/*__META_JSON__*/" not in template or "/*__REGIONS_JSON__*/" not in template:
        raise SystemExit("regions 模板缺少数据占位符")
    runtime = template.replace("/*__META_JSON__*/", json.dumps(meta, ensure_ascii=False, separators=(",", ":")))
    runtime = runtime.replace("/*__REGIONS_JSON__*/", json.dumps(regions, ensure_ascii=False, separators=(",", ":")))
    runtime_path = args.project / "src" / "regions.js"
    runtime_path.write_text(runtime, encoding="utf-8", newline="\n")
    print(f"built {runtime_path} ({len(regions)} regions: {dict(counts)}; skipped missing geo: {skipped_missing_geo})")
    print(f"wrote {json_path}")


if __name__ == "__main__":
    main()
