#!/usr/bin/env python3
"""从 data/site.json 与 demos/*/meta.json 生成本地可用的目录数据。

产物：
  data/catalog.json  —— 机器可读的完整索引（供后续检索、静态分析、RAG 等使用）
  data/catalog.js    —— 同一份数据的浏览器包装（window.__ALGO_DATA__，兼容 file:// 本地打开）

用法：
  python scripts/build_catalog.py
  python scripts/build_catalog.py --check   # 只校验，不写文件
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from collections import Counter
from datetime import datetime
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent.parent
SITE_FILE = ROOT / "data" / "site.json"
DEMOS_DIR = ROOT / "demos"
JSON_OUT = ROOT / "data" / "catalog.json"
JS_OUT = ROOT / "data" / "catalog.js"

SLUG_RE = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
COLOR_RE = re.compile(r"^#[0-9a-fA-F]{6}$")
REQUIRED_ITEM_FIELDS = ("slug", "title", "summary", "category", "date")


class BuildError(Exception):
    pass


def load_json(path: Path) -> Any:
    if not path.exists():
        raise BuildError(f"找不到文件：{path.relative_to(ROOT).as_posix()}")
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except json.JSONDecodeError as exc:
        raise BuildError(
            f"{path.relative_to(ROOT).as_posix()} 不是合法 JSON："
            f"第 {exc.lineno} 行第 {exc.colno} 列，{exc.msg}"
        ) from exc


def require_str(
    obj: dict[str, Any],
    key: str,
    where: str,
    errors: list[str],
    *,
    allow_empty: bool = False,
) -> str:
    value = obj.get(key)
    if not isinstance(value, str) or (not allow_empty and not value.strip()):
        errors.append(f"{where}: 字段 `{key}` 需要是非空字符串")
        return ""
    return value.strip()


def optional_str(
    obj: dict[str, Any], key: str, where: str, errors: list[str]
) -> str:
    value = obj.get(key, "")
    if value is None:
        return ""
    if not isinstance(value, str):
        errors.append(f"{where}: 字段 `{key}` 需要是字符串")
        return ""
    return value.strip()


def string_list(
    obj: dict[str, Any], key: str, where: str, errors: list[str]
) -> list[str]:
    value = obj.get(key, [])
    if value is None:
        return []
    if not isinstance(value, list) or not all(isinstance(x, str) for x in value):
        errors.append(f"{where}: 字段 `{key}` 需要是字符串数组")
        return []
    seen: set[str] = set()
    result: list[str] = []
    for raw in value:
        text = raw.strip()
        if text and text not in seen:
            seen.add(text)
            result.append(text)
    return result


def normalize_site(errors: list[str]) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    doc = load_json(SITE_FILE)
    if not isinstance(doc, dict):
        raise BuildError("data/site.json 顶层需要是对象")

    raw_site = doc.get("site")
    if not isinstance(raw_site, dict):
        raise BuildError("data/site.json: 缺少 `site` 对象")

    site = {
        "title": require_str(raw_site, "title", "data/site.json → site", errors),
        "tagline": optional_str(raw_site, "tagline", "data/site.json → site", errors),
        "subtitle": optional_str(raw_site, "subtitle", "data/site.json → site", errors),
        "description": optional_str(
            raw_site, "description", "data/site.json → site", errors
        ),
        "author": optional_str(raw_site, "author", "data/site.json → site", errors),
    }

    raw_categories = doc.get("categories")
    if not isinstance(raw_categories, list) or not raw_categories:
        raise BuildError("data/site.json: `categories` 需要是非空数组")

    categories: list[dict[str, Any]] = []
    seen_ids: set[str] = set()
    for index, raw in enumerate(raw_categories, start=1):
        where = f"data/site.json → categories[{index}]"
        if not isinstance(raw, dict):
            errors.append(f"{where}: 需要是对象")
            continue
        cid = require_str(raw, "id", where, errors)
        name = require_str(raw, "name", where, errors)
        if cid:
            if not SLUG_RE.match(cid):
                errors.append(
                    f"{where}: 分类 id `{cid}` 只能使用小写字母、数字和连字符"
                )
            if cid in seen_ids:
                errors.append(f"{where}: 分类 id `{cid}` 重复")
            seen_ids.add(cid)
        description = optional_str(raw, "description", where, errors)
        color = optional_str(raw, "color", where, errors) or "#6b7280"
        if not COLOR_RE.match(color):
            errors.append(f"{where}: color `{color}` 需要是 #RRGGBB 格式")
        categories.append(
            {
                "id": cid,
                "name": name,
                "description": description,
                "color": color,
            }
        )
    return site, categories


def normalize_demos(
    categories: list[dict[str, Any]], errors: list[str]
) -> list[dict[str, Any]]:
    cat_map = {c["id"]: c for c in categories}
    if not DEMOS_DIR.is_dir():
        raise BuildError("找不到 demos/ 目录")

    demo_dirs = sorted(
        p
        for p in DEMOS_DIR.iterdir()
        if p.is_dir() and not p.name.startswith((".", "_"))
    )
    items: list[dict[str, Any]] = []

    for demo_dir in demo_dirs:
        folder_slug = demo_dir.name
        meta_path = demo_dir / "meta.json"
        where = f"demos/{folder_slug}/meta.json"

        if not meta_path.exists():
            errors.append(f"{where}: 缺少 meta.json（每个展品目录都需要一份元数据）")
            continue

        try:
            meta = load_json(meta_path)
        except BuildError as exc:
            errors.append(str(exc))
            continue

        if not isinstance(meta, dict):
            errors.append(f"{where}: 顶层需要是对象")
            continue

        for field in REQUIRED_ITEM_FIELDS:
            if field not in meta:
                errors.append(f"{where}: 缺少必填字段 `{field}`")

        slug = require_str(meta, "slug", where, errors)
        if slug and slug != folder_slug:
            errors.append(
                f"{where}: slug `{slug}` 必须与目录名 `{folder_slug}` 一致"
            )
        if slug and not SLUG_RE.match(slug):
            errors.append(
                f"{where}: slug `{slug}` 只能使用小写字母、数字和连字符"
            )

        title = require_str(meta, "title", where, errors)
        subtitle = optional_str(meta, "subtitle", where, errors)
        summary = require_str(meta, "summary", where, errors)
        category = require_str(meta, "category", where, errors)
        if category and category not in cat_map:
            known = "、".join(cat_map) or "（无）"
            errors.append(
                f"{where}: 分类 `{category}` 未在 data/site.json 中定义；"
                f"可用分类：{known}"
            )

        date_str = require_str(meta, "date", where, errors)
        if date_str:
            try:
                datetime.strptime(date_str, "%Y-%m-%d")
            except ValueError:
                errors.append(f"{where}: date `{date_str}` 需要是 YYYY-MM-DD 格式")

        tags = string_list(meta, "tags", where, errors)
        keywords = string_list(meta, "keywords", where, errors)

        raw_paper = meta.get("paper", {})
        if raw_paper is None:
            raw_paper = {}
        if not isinstance(raw_paper, dict):
            errors.append(f"{where}: 字段 `paper` 需要是对象")
            raw_paper = {}
        paper_where = f"{where} → paper"
        paper_title = optional_str(raw_paper, "title", paper_where, errors)
        paper_authors = string_list(raw_paper, "authors", paper_where, errors)
        paper_venue = optional_str(raw_paper, "venue", paper_where, errors)
        paper_url = optional_str(raw_paper, "url", paper_where, errors)
        paper_year = raw_paper.get("year")
        if paper_year not in (None, ""):
            try:
                paper_year = int(paper_year)
            except (TypeError, ValueError):
                errors.append(f"{paper_where}: year 需要是整数")
                paper_year = None
        paper: dict[str, Any] = {}
        if paper_title:
            paper["title"] = paper_title
        if paper_authors:
            paper["authors"] = paper_authors
        if paper_year is not None:
            paper["year"] = paper_year
        if paper_venue:
            paper["venue"] = paper_venue
        if paper_url:
            paper["url"] = paper_url

        entry_raw = optional_str(meta, "entry", where, errors)
        entry = entry_raw or f"demos/{folder_slug}/index.html"
        entry_path = Path(entry)
        if entry_path.is_absolute() or ".." in entry_path.parts:
            errors.append(f"{where}: entry 必须是项目内的相对路径")
        elif not (ROOT / entry_path).is_file():
            errors.append(f"{where}: entry 指向的文件不存在：{entry}")

        cover_raw = optional_str(meta, "cover", where, errors)
        if not cover_raw and (demo_dir / "cover.svg").is_file():
            cover_raw = "cover.svg"
        cover = ""
        if cover_raw:
            cover_path_raw = Path(cover_raw)
            if cover_path_raw.is_absolute() or ".." in cover_path_raw.parts:
                errors.append(f"{where}: cover 必须是 demo 目录内的相对路径")
            else:
                cover_path = Path(f"demos/{folder_slug}") / cover_path_raw
                if not (ROOT / cover_path).is_file():
                    errors.append(f"{where}: cover 指向的文件不存在：{cover_path.as_posix()}")
                else:
                    cover = cover_path.as_posix()

        difficulty = optional_str(meta, "difficulty", where, errors)
        status = optional_str(meta, "status", where, errors)
        featured = meta.get("featured", False)
        if not isinstance(featured, bool):
            errors.append(f"{where}: featured 需要是 true 或 false")
            featured = False

        item: dict[str, Any] = {
            "slug": slug or folder_slug,
            "title": title,
            "subtitle": subtitle,
            "summary": summary,
            "category": category,
            "tags": tags,
            "keywords": keywords,
            "paper": paper,
            "difficulty": difficulty,
            "status": status,
            "date": date_str,
            "featured": featured,
            "entry": entry,
            "cover": cover,
        }
        if category in cat_map:
            item["categoryName"] = cat_map[category]["name"]
        items.append(item)

    return items


def with_search_text(item: dict[str, Any]) -> dict[str, Any]:
    paper = item.get("paper", {})
    fields: list[Any] = [
        item.get("slug", ""),
        item.get("title", ""),
        item.get("subtitle", ""),
        item.get("summary", ""),
        item.get("category", ""),
        item.get("categoryName", ""),
        *item.get("tags", []),
        *item.get("keywords", []),
        paper.get("title", ""),
        *paper.get("authors", []),
        paper.get("year", ""),
        paper.get("venue", ""),
        item.get("difficulty", ""),
        item.get("status", ""),
        item.get("date", ""),
    ]
    search_text = " ".join(str(x) for x in fields if x not in (None, "")).lower()
    result = dict(item)
    result["searchText"] = search_text
    return result


def build_payload() -> dict[str, Any]:
    errors: list[str] = []
    site, categories = normalize_site(errors)
    items = normalize_demos(categories, errors)

    if errors:
        raise BuildError("\n".join(f"  - {msg}" for msg in errors))

    items = [with_search_text(item) for item in items]
    items.sort(key=lambda x: x["title"].lower())
    items.sort(key=lambda x: x["date"], reverse=True)

    category_counts = Counter(item["category"] for item in items)
    categories_out = [
        {**category, "count": category_counts.get(category["id"], 0)}
        for category in categories
    ]
    all_tags = sorted({tag for item in items for tag in item.get("tags", [])})
    stats = {
        "items": len(items),
        "categories": len(categories_out),
        "categoriesUsed": sum(1 for c in categories_out if c["count"] > 0),
        "tags": len(all_tags),
        "lastUpdated": items[0]["date"] if items else None,
    }
    return {
        "schemaVersion": 1,
        "site": site,
        "categories": categories_out,
        "items": items,
        "tags": all_tags,
        "stats": stats,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="构建少年游的展品目录")
    parser.add_argument(
        "--check", action="store_true", help="只校验数据，不写入生成文件"
    )
    args = parser.parse_args()

    try:
        payload = build_payload()
    except BuildError as exc:
        print("构建失败：", file=sys.stderr)
        print(str(exc), file=sys.stderr)
        return 1

    stats = payload["stats"]
    if args.check:
        print(
            f"校验通过：{stats['items']} 个展品，"
            f"{stats['categories']} 个分类，{stats['tags']} 个标签。"
        )
        return 0

    JSON_OUT.write_text(
        json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    js = (
        "/* AUTO-GENERATED by scripts/build_catalog.py — do not edit by hand. */\n"
        "window.__ALGO_DATA__ = "
        + json.dumps(payload, ensure_ascii=False, indent=2)
        + ";\n"
    )
    JS_OUT.write_text(js, encoding="utf-8")

    print(
        f"已生成目录：{stats['items']} 个展品，"
        f"{stats['categories']} 个分类，{stats['tags']} 个标签。"
    )
    print(f"  - {JSON_OUT.relative_to(ROOT).as_posix()}")
    print(f"  - {JS_OUT.relative_to(ROOT).as_posix()}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
