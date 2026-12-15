#!/usr/bin/env python3
"""
Live GitHub Profile Telemetry & SVG Asset Generator for D Venkata Abhishek (@dabhishek9035-ui).

Fetches live contribution history (past 365 days + monthly progression), account stats,
repository metadata, and language distribution using only the Python 3 standard library.
Renders dual-theme (Dark & Light) WCAG 2.2 AA-compliant architectural & isometric 3D/2D SVGs
into ./assets/ and updates the live telemetry block inside ./README.md.
"""

from __future__ import annotations

import argparse
import calendar
import datetime as dt
import html
import json
import os
import re
import urllib.error
import urllib.request
from collections import defaultdict
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

USERNAME = "dabhishek9035-ui"
REPO_ROOT = Path(__file__).resolve().parent.parent
ASSETS_DIR = REPO_ROOT / "assets"
CACHE_PATH = REPO_ROOT / ".cache" / "github_snapshot.json"
README_PATH = REPO_ROOT / "README.md"

FONT_SANS = "'Segoe UI', -apple-system, BlinkMacSystemFont, 'Inter', Roboto, Helvetica, Arial, sans-serif"
FONT_MONO = "'JetBrains Mono', 'Cascadia Mono', 'SFMono-Regular', Consolas, 'Liberation Mono', Menlo, monospace"

THEMES: Dict[str, Dict[str, Any]] = {
    "dark": {
        "mode": "dark",
        "canvas": "#0D1117",
        "card": "#131922",
        "card_alt": "#171F2B",
        "panel": "#1C2533",
        "border": "#2A3648",
        "border_subtle": "#202A38",
        "grid": "#222D3D",
        "ink": "#F0F6FC",
        "ink_sec": "#C2CCD6",
        "ink_muted": "#98A4B3",
        "cyan": "#38BDF8",
        "cyan_soft": "#132F44",
        "teal": "#5EEAD4",
        "teal_soft": "#123536",
        "indigo": "#A5B4FC",
        "indigo_soft": "#202547",
        "amber": "#FBBF24",
        "amber_soft": "#362912",
        "shadow": "#070A0E",
        # Ordered perceptual lightness scale for continuous contribution counts (0 is distinct recessed state)
        "heat": ["#18202C", "#113B4C", "#0E6B84", "#18A4C7", "#5EEAD4"],
        "heat_stroke": ["#243042", "#185168", "#1586A3", "#38BDF8", "#99F6E4"],
        # 3D isometric slab lighting triples: (top_lit, left_mid, right_shaded, stroke)
        "iso_cyan": ("#38BDF8", "#0284C7", "#075985", "#7DD3FC"),
        "iso_teal": ("#5EEAD4", "#14B8A6", "#0F766E", "#99F6E4"),
        "iso_indigo": ("#A5B4FC", "#6366F1", "#3730A3", "#C7D2FE"),
        "iso_amber": ("#FCD34D", "#F59E0B", "#B45309", "#FDE68A"),
        "bar_normal": ("#38BDF8", "#0284C7", "#075985", "#7DD3FC"),
        "bar_peak": ("#5EEAD4", "#14B8A6", "#0F766E", "#99F6E4"),
        "bar_current": ("#FCD34D", "#F59E0B", "#B45309", "#FDE68A"),
        "bar_zero": ("#202A38", "#1A222E", "#141B24", "#2A3648"),
    },
    "light": {
        "mode": "light",
        "canvas": "#FFFFFF",
        "card": "#F7F9FC",
        "card_alt": "#FFFFFF",
        "panel": "#EEF2F7",
        "border": "#D0D7DE",
        "border_subtle": "#E2E8F0",
        "grid": "#E2E8F0",
        "ink": "#0F172A",
        "ink_sec": "#334155",
        "ink_muted": "#475569",
        "cyan": "#0369A1",
        "cyan_soft": "#E0F2FE",
        "teal": "#0F766E",
        "teal_soft": "#CCFBF1",
        "indigo": "#4338CA",
        "indigo_soft": "#E0E7FF",
        "amber": "#9A3412",
        "amber_soft": "#FEF3C7",
        "shadow": "#CBD5E1",
        # Ordered perceptual lightness scale (monotonically deeper density on light paper)
        "heat": ["#EBEDF0", "#BAE6FD", "#38BDF8", "#0284C7", "#0C4A6E"],
        "heat_stroke": ["#D5DCE3", "#7DD3FC", "#0284C7", "#0369A1", "#082F49"],
        "iso_cyan": ("#38BDF8", "#0284C7", "#0369A1", "#075985"),
        "iso_teal": ("#2DD4BF", "#0D9488", "#0F766E", "#115E59"),
        "iso_indigo": ("#818CF8", "#4F46E5", "#3730A3", "#312E81"),
        "iso_amber": ("#FBBF24", "#D97706", "#B45309", "#92400E"),
        "bar_normal": ("#38BDF8", "#0284C7", "#0369A1", "#0284C7"),
        "bar_peak": ("#2DD4BF", "#0D9488", "#0F766E", "#0F766E"),
        "bar_current": ("#FBBF24", "#D97706", "#B45309", "#B45309"),
        "bar_zero": ("#E2E8F0", "#CBD5E1", "#94A3B8", "#CBD5E1"),
    },
}

LANG_COLORS: Dict[str, Tuple[str, str]] = {
    "TypeScript": ("#38BDF8", "#0284C7"),
    "Python": ("#5EEAD4", "#0D9488"),
    "JavaScript": ("#FBBF24", "#D97706"),
    "Jupyter Notebook": ("#FB923C", "#EA580C"),
    "HTML": ("#F87171", "#DC2626"),
    "CSS": ("#A5B4FC", "#4F46E5"),
    "Other": ("#94A3B8", "#64748B"),
}


def esc(val: Any) -> str:
    return html.escape(str(val), quote=True)


def http_get(url: str, token: Optional[str] = None, accept: str = "application/vnd.github+json") -> str:
    headers = {
        "User-Agent": f"{USERNAME}-profile-generator/1.0",
        "Accept": accept,
    }
    if token and "api.github.com" in url:
        headers["Authorization"] = f"Bearer {token}"
    req = urllib.request.Request(url, headers=headers)
    with urllib.request.urlopen(req, timeout=25) as resp:
        return resp.read().decode("utf-8", errors="replace")


def fetch_graphql_contributions(username: str, token: str) -> Optional[List[Dict[str, Any]]]:
    query = """
    query($login: String!) {
      user(login: $login) {
        contributionsCollection {
          contributionCalendar {
            totalContributions
            weeks {
              contributionDays {
                date
                contributionCount
                contributionLevel
              }
            }
          }
        }
      }
    }
    """
    level_map = {
        "NONE": 0,
        "FIRST_QUARTILE": 1,
        "SECOND_QUARTILE": 2,
        "THIRD_QUARTILE": 3,
        "FOURTH_QUARTILE": 4,
    }
    payload = json.dumps({"query": query, "variables": {"login": username}}).encode("utf-8")
    req = urllib.request.Request(
        "https://api.github.com/graphql",
        data=payload,
        headers={
            "User-Agent": f"{USERNAME}-profile-generator/1.0",
            "Authorization": f"Bearer {token}",
            "Content-Type": "application/json",
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=25) as resp:
            data = json.loads(resp.read().decode("utf-8"))
        weeks = data["data"]["user"]["contributionsCollection"]["contributionCalendar"]["weeks"]
        days = []
        for w in weeks:
            for d in w["contributionDays"]:
                days.append({
                    "date": d["date"],
                    "count": int(d["contributionCount"]),
                    "level": level_map.get(d["contributionLevel"], 0),
                })
        return sorted(days, key=lambda x: x["date"])
    except Exception as exc:
        print(f"[info] GraphQL contributions fallback to public calendar ({exc})")
        return None


def fetch_public_contributions(username: str) -> List[Dict[str, Any]]:
    page = http_get(f"https://github.com/users/{username}/contributions", token=None, accept="text/html")
    cells: Dict[str, Dict[str, Any]] = {}
    for tag in re.findall(r"<td[^>]+data-date=\"[^\"]+\"[^>]*>", page):
        cid_m = re.search(r'id="([^"]+)"', tag)
        dt_m = re.search(r'data-date="(\d{4}-\d{2}-\d{2})"', tag)
        lvl_m = re.search(r'data-level="(\d)"', tag)
        if dt_m and lvl_m:
            cid = cid_m.group(1) if cid_m else dt_m.group(1)
            cells[cid] = {"date": dt_m.group(1), "level": int(lvl_m.group(1)), "count": 0}

    for m in re.finditer(r'<tool-tip[^>]*for="([^"]+)"[^>]*>([\s\S]*?)</tool-tip>', page):
        cid, txt = m.group(1), m.group(2).strip()
        if cid in cells:
            cm = re.search(r"(\d+)\s+contribution", txt)
            if cm:
                cells[cid]["count"] = int(cm.group(1))

    return sorted(cells.values(), key=lambda x: x["date"])


def load_or_fetch_snapshot(use_cache_only: bool = False) -> Dict[str, Any]:
    if use_cache_only and CACHE_PATH.exists():
        return json.loads(CACHE_PATH.read_text(encoding="utf-8"))

    token = os.environ.get("GH_TOKEN") or os.environ.get("GITHUB_TOKEN")
    cached: Dict[str, Any] = {}
    if CACHE_PATH.exists():
        try:
            cached = json.loads(CACHE_PATH.read_text(encoding="utf-8"))
        except Exception:
            cached = {}

    # 1. Contributions (GraphQL with token, else zero-quota public HTML)
    days = None
    if token:
        days = fetch_graphql_contributions(USERNAME, token)
    if not days:
        try:
            days = fetch_public_contributions(USERNAME)
        except Exception as exc:
            print(f"[warn] Public contributions fetch failed, using cache: {exc}")
            days = cached.get("days", [])

    # 2. Profile & repositories
    try:
        user_info = json.loads(http_get(f"https://api.github.com/users/{USERNAME}", token=token))
        repos_raw = json.loads(
            http_get(f"https://api.github.com/users/{USERNAME}/repos?per_page=100&sort=updated", token=token)
        )
    except Exception as exc:
        print(f"[warn] GitHub REST user/repos fetch failed, using cache: {exc}")
        user_info = cached.get("user", {})
        repos_raw = cached.get("repos", [])

    # 3. Language breakdown across original non-profile repositories
    cached_lang_by_repo = {
        r["name"]: r.get("languages_breakdown", {})
        for r in cached.get("repos", [])
        if isinstance(r, dict) and "name" in r
    }
    repos: List[Dict[str, Any]] = []
    lang_bytes: Dict[str, int] = defaultdict(int)

    for r in repos_raw:
        name = r["name"]
        is_fork = bool(r.get("fork", False))
        pushed_at = r.get("pushed_at") or ""
        # Reuse cached language breakdown if pushed_at unchanged and no token (preserves unauthenticated quota)
        prev_repo = next((pr for pr in cached.get("repos", []) if pr.get("name") == name), None)
        langs: Dict[str, int] = {}
        if not is_fork and name.lower() != USERNAME.lower():
            if prev_repo and prev_repo.get("pushed_at") == pushed_at and prev_repo.get("languages_breakdown") and not token:
                langs = prev_repo["languages_breakdown"]
            else:
                try:
                    langs = json.loads(
                        http_get(f"https://api.github.com/repos/{USERNAME}/{name}/languages", token=token)
                    )
                except Exception:
                    langs = cached_lang_by_repo.get(name, {})
            for k, v in langs.items():
                lang_bytes[k] += int(v)

        repos.append({
            "name": name,
            "description": r.get("description"),
            "language": r.get("language"),
            "stars": int(r.get("stargazers_count", r.get("stars", 0))),
            "forks": int(r.get("forks_count", r.get("forks", 0))),
            "fork": is_fork,
            "created_at": r.get("created_at"),
            "pushed_at": pushed_at,
            "homepage": r.get("homepage"),
            "html_url": r.get("html_url", f"https://github.com/{USERNAME}/{name}"),
            "languages_breakdown": langs,
        })

    if not lang_bytes and cached.get("lang_bytes"):
        lang_bytes.update(cached["lang_bytes"])

    snapshot = {
        "fetched_at": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "user": {
            "login": user_info.get("login", USERNAME),
            "name": user_info.get("name", "D Venkata Abhishek"),
            "bio": user_info.get("bio", ""),
            "public_repos": int(user_info.get("public_repos", len(repos))),
            "followers": int(user_info.get("followers", 17)),
            "following": int(user_info.get("following", 13)),
            "created_at": user_info.get("created_at", "2025-11-21T11:05:16Z"),
        },
        "days": days,
        "repos": repos,
        "lang_bytes": dict(lang_bytes),
    }

    CACHE_PATH.parent.mkdir(parents=True, exist_ok=True)
    CACHE_PATH.write_text(json.dumps(snapshot, indent=2), encoding="utf-8")
    return snapshot


def compute_metrics(snapshot: Dict[str, Any]) -> Dict[str, Any]:
    days = sorted(snapshot["days"], key=lambda d: d["date"])
    total_contribs = sum(d["count"] for d in days)
    active_days = sum(1 for d in days if d["count"] > 0)
    peak_day = max(days, key=lambda d: d["count"]) if days else {"date": "", "count": 0}

    # Longest streak & current/recent 30d + 90d momentum
    longest_streak = 0
    cur = 0
    for d in days:
        if d["count"] > 0:
            cur += 1
            longest_streak = max(longest_streak, cur)
        else:
            cur = 0

    # Trailing current streak (allowing today to be 0 if yesterday was active)
    current_streak = 0
    for idx in range(len(days) - 1, -1, -1):
        if days[idx]["count"] > 0:
            current_streak += 1
        elif idx == len(days) - 1:
            continue
        else:
            break

    last_30 = sum(d["count"] for d in days[-30:])
    last_90 = sum(d["count"] for d in days[-90:])

    # Rolling 12 months ending at the latest date in `days`
    end_date = dt.date.fromisoformat(days[-1]["date"]) if days else dt.date.today()
    months_order: List[str] = []
    y, m = end_date.year, end_date.month
    for _ in range(12):
        months_order.append(f"{y:04d}-{m:02d}")
        m -= 1
        if m == 0:
            m = 12
            y -= 1
    months_order.reverse()

    monthly_map: Dict[str, Dict[str, Any]] = {
        ym: {"ym": ym, "count": 0, "active_days": 0, "max_day": 0} for ym in months_order
    }
    for d in days:
        ym = d["date"][:7]
        if ym in monthly_map:
            monthly_map[ym]["count"] += d["count"]
            if d["count"] > 0:
                monthly_map[ym]["active_days"] += 1
            monthly_map[ym]["max_day"] = max(monthly_map[ym]["max_day"], d["count"])

    monthly_list: List[Dict[str, Any]] = []
    for ym in months_order:
        yr_i, mo_i = int(ym[:4]), int(ym[5:7])
        days_in_mo = calendar.monthrange(yr_i, mo_i)[1]
        is_current = (yr_i == end_date.year and mo_i == end_date.month and end_date.day < days_in_mo)
        projected = None
        if is_current and end_date.day >= 3 and monthly_map[ym]["count"] > 0:
            projected = round(monthly_map[ym]["count"] * (days_in_mo / end_date.day))
        monthly_list.append({
            **monthly_map[ym],
            "label": dt.date(yr_i, mo_i, 1).strftime("%b"),
            "full_label": dt.date(yr_i, mo_i, 1).strftime("%b %Y"),
            "is_current_partial": is_current,
            "elapsed_days": end_date.day if is_current else days_in_mo,
            "days_in_month": days_in_mo,
            "projected": projected,
        })

    repos = snapshot["repos"]
    orig_repos = [r for r in repos if not r.get("fork") and r["name"].lower() != USERNAME.lower()]
    total_stars = sum(int(r.get("stars", 0)) for r in repos)
    total_forks = sum(int(r.get("forks", 0)) for r in repos)

    primary_lang_counts: Dict[str, int] = defaultdict(int)
    for r in orig_repos:
        lang = r.get("language") or "Other"
        primary_lang_counts[lang] += 1

    lang_bytes = snapshot.get("lang_bytes", {})
    total_bytes = sum(lang_bytes.values()) or 1

    # Build clean top languages summary combining byte % and primary repo counts
    top_langs_order = ["TypeScript", "Python", "JavaScript", "Jupyter Notebook", "HTML", "CSS"]
    lang_rows = []
    used_bytes = 0
    for lname in top_langs_order:
        b = int(lang_bytes.get(lname, 0))
        if b > 0:
            used_bytes += b
            lang_rows.append({
                "name": "Jupyter" if lname == "Jupyter Notebook" else lname,
                "raw_name": lname,
                "bytes": b,
                "pct": 100.0 * b / total_bytes,
                "repos": primary_lang_counts.get(lname, 0),
            })
    other_bytes = max(0, total_bytes - used_bytes)
    if other_bytes > 0:
        other_repos = sum(v for k, v in primary_lang_counts.items() if k not in top_langs_order)
        lang_rows.append({
            "name": "Go / Rust / Java / SQL",
            "raw_name": "Other",
            "bytes": other_bytes,
            "pct": 100.0 * other_bytes / total_bytes,
            "repos": other_repos,
        })

    repo_lookup = {r["name"]: r for r in repos}

    return {
        "user": snapshot["user"],
        "days": days,
        "start_date": days[0]["date"] if days else "",
        "end_date": days[-1]["date"] if days else "",
        "end_date_obj": end_date,
        "total_contribs": total_contribs,
        "active_days": active_days,
        "active_pct": (100.0 * active_days / len(days)) if days else 0.0,
        "peak_day": peak_day,
        "longest_streak": longest_streak,
        "current_streak": current_streak,
        "last_30": last_30,
        "last_90": last_90,
        "last_90_pct": (100.0 * last_90 / total_contribs) if total_contribs else 0.0,
        "monthly": monthly_list,
        "public_repos": max(snapshot["user"].get("public_repos", 0), len(repos)),
        "orig_repos_count": len(orig_repos),
        "fork_repos_count": sum(1 for r in repos if r.get("fork")),
        "total_stars": total_stars,
        "total_forks": total_forks,
        "followers": snapshot["user"].get("followers", 0),
        "following": snapshot["user"].get("following", 0),
        "total_bytes": total_bytes,
        "total_langs_count": len(lang_bytes),
        "lang_rows": lang_rows,
        "primary_lang_counts": dict(primary_lang_counts),
        "repo_lookup": repo_lookup,
    }


# ---------------------------------------------------------------------------
# Isometric 3D & Orthographic SVG Drawing Primitives
# ---------------------------------------------------------------------------

def iso_pt(ox: float, oy: float, x: float, y: float, z: float, ux: float = 0.883, uy: float = 0.470) -> Tuple[float, float]:
    """True orthographic axonometric projection: +x down-right, +y down-left, +z up."""
    return (ox + (x - y) * ux, oy + (x + y) * uy - z)


def fmt_pts(pts: List[Tuple[float, float]]) -> str:
    return " ".join(f"{px:.1f},{py:.1f}" for px, py in pts)


def draw_iso_slab(
    ox: float,
    oy: float,
    x0: float,
    y0: float,
    z0: float,
    w: float,
    d: float,
    h: float,
    colors: Tuple[str, str, str, str],
    shadow_color: Optional[str] = None,
    shadow_opacity: float = 0.35,
) -> str:
    """Renders an axonometric 3D slab with top, left-lit, right-shaded faces and specular bevel."""
    top_c, left_c, right_c, edge_c = colors
    x1, y1, z1 = x0 + w, y0 + d, z0 + h
    parts: List[str] = []

    if shadow_color:
        s_pts = [
            iso_pt(ox, oy, x0 + 4, y0 + 4, z0),
            iso_pt(ox, oy, x1 + 6, y0 + 4, z0),
            iso_pt(ox, oy, x1 + 6, y1 + 6, z0),
            iso_pt(ox, oy, x0 + 4, y1 + 6, z0),
        ]
        parts.append(f'<polygon points="{fmt_pts(s_pts)}" fill="{shadow_color}" fill-opacity="{shadow_opacity:.2f}"/>')

    p001 = iso_pt(ox, oy, x0, y0, z1)
    p101 = iso_pt(ox, oy, x1, y0, z1)
    p111 = iso_pt(ox, oy, x1, y1, z1)
    p011 = iso_pt(ox, oy, x0, y1, z1)
    p010 = iso_pt(ox, oy, x0, y1, z0)
    p110 = iso_pt(ox, oy, x1, y1, z0)
    p100 = iso_pt(ox, oy, x1, y0, z0)

    # Left-front face (y = y1)
    parts.append(
        f'<polygon points="{fmt_pts([p011, p111, p110, p010])}" fill="{left_c}" stroke="{edge_c}" stroke-width="0.6" stroke-opacity="0.45"/>'
    )
    # Right-front face (x = x1)
    parts.append(
        f'<polygon points="{fmt_pts([p111, p101, p100, p110])}" fill="{right_c}" stroke="{edge_c}" stroke-width="0.6" stroke-opacity="0.35"/>'
    )
    # Top face (z = z1)
    parts.append(
        f'<polygon points="{fmt_pts([p001, p101, p111, p011])}" fill="{top_c}" stroke="{edge_c}" stroke-width="0.85" stroke-opacity="0.75"/>'
    )
    # Specular front ridge highlight
    parts.append(
        f'<polyline points="{fmt_pts([p011, p111, p101])}" fill="none" stroke="{edge_c}" stroke-width="1.15" stroke-opacity="0.9"/>'
    )
    return "\n  ".join(parts)


def draw_oblique_bar(
    x: float,
    y_base: float,
    w: float,
    h: float,
    dx: float,
    dy: float,
    colors: Tuple[str, str, str, str],
    shadow_color: str,
    is_dark: bool,
) -> str:
    """
    Orthographic oblique 3D extruded column for accurate baseline-aligned charts.
    Front face aligns strictly to [y_base - h, y_base] so Y-axis readings are 100% honest.
    """
    top_c, front_c, side_c, edge_c = colors
    y_top = y_base - h
    parts: List[str] = []

    # Ground contact shadow
    sh_op = 0.42 if is_dark else 0.55
    sh_pts = [(x + 3, y_base), (x + w + dx + 4, y_base), (x + w + dx + 8, y_base - dy + 2), (x + 7, y_base + 2)]
    parts.append(f'<polygon points="{fmt_pts(sh_pts)}" fill="{shadow_color}" fill-opacity="{sh_op:.2f}"/>')

    # Front face
    parts.append(
        f'<rect x="{x:.1f}" y="{y_top:.1f}" width="{w:.1f}" height="{h:.1f}" fill="{front_c}" stroke="{edge_c}" stroke-width="0.6" stroke-opacity="0.5"/>'
    )
    # Right extruded side face
    side_pts = [(x + w, y_top), (x + w + dx, y_top - dy), (x + w + dx, y_base - dy), (x + w, y_base)]
    parts.append(
        f'<polygon points="{fmt_pts(side_pts)}" fill="{side_c}" stroke="{edge_c}" stroke-width="0.6" stroke-opacity="0.4"/>'
    )
    # Extruded top face catching key light
    top_pts = [(x, y_top), (x + dx, y_top - dy), (x + w + dx, y_top - dy), (x + w, y_top)]
    parts.append(
        f'<polygon points="{fmt_pts(top_pts)}" fill="{top_c}" stroke="{edge_c}" stroke-width="0.8" stroke-opacity="0.85"/>'
    )
    return "\n  ".join(parts)


# ---------------------------------------------------------------------------
# 1. Hero Banner SVG (920 x 315) — Editorial Identity + Isometric 3D ML Stack
# ---------------------------------------------------------------------------

def render_hero_banner(metrics: Dict[str, Any], t: Dict[str, Any]) -> str:
    W, H = 920, 315
    is_dark = t["mode"] == "dark"

    # Isometric 4-Tier Applied AI Stack on the right (x: 560..895)
    ox, oy = 684.0, 190.0
    iso_layers = []

    # Subtle axonometric floor grid beneath the stack
    grid_lines = []
    for step in range(0, 96, 24):
        p1 = iso_pt(ox, oy, float(step), 0.0, 0.0)
        p2 = iso_pt(ox, oy, float(step), 96.0, 0.0)
        q1 = iso_pt(ox, oy, 0.0, float(step), 0.0)
        q2 = iso_pt(ox, oy, 96.0, float(step), 0.0)
        grid_lines.append(f'<line x1="{p1[0]:.1f}" y1="{p1[1]:.1f}" x2="{p2[0]:.1f}" y2="{p2[1]:.1f}" stroke="{t["grid"]}" stroke-width="1"/>')
        grid_lines.append(f'<line x1="{q1[0]:.1f}" y1="{q1[1]:.1f}" x2="{q2[0]:.1f}" y2="{q2[1]:.1f}" stroke="{t["grid"]}" stroke-width="1"/>')

    # Tier 1 (Base): Multimodal Forensics (Verity)
    iso_layers.append(draw_iso_slab(ox, oy, 8, 8, 0, 76, 76, 15, t["iso_cyan"], shadow_color=t["shadow"], shadow_opacity=0.45))
    # Vertical data conduit pillars between Tier 1 & Tier 2
    iso_layers.append(draw_iso_slab(ox, oy, 38, 38, 15, 16, 16, 19, t["bar_zero"]))
    # Tier 2: Vision & Domain Transfer (ViT-B/16 vs CNN)
    iso_layers.append(draw_iso_slab(ox, oy, 13, 13, 34, 66, 66, 14, t["iso_indigo"]))
    iso_layers.append(draw_iso_slab(ox, oy, 38, 38, 48, 16, 16, 19, t["bar_zero"]))
    # Tier 3: Evidence Retrieval & NLI (E5 + BART)
    iso_layers.append(draw_iso_slab(ox, oy, 18, 18, 67, 56, 56, 14, t["iso_teal"]))
    iso_layers.append(draw_iso_slab(ox, oy, 39, 39, 81, 14, 14, 19, t["bar_zero"]))
    # Tier 4 (Apex): Policy-Gated Local MCP Agent (Pengu)
    iso_layers.append(draw_iso_slab(ox, oy, 23, 23, 100, 46, 46, 16, t["iso_amber"]))
    # Core neural landmark beacon on apex
    iso_layers.append(draw_iso_slab(ox, oy, 38, 38, 116, 16, 16, 11, t["iso_cyan"]))

    # Leader callouts anchored cleanly to the right edge of each isometric tier
    tiers_meta = [
        (iso_pt(ox, oy, 69, 23, 110), 758, 58, "PENGU MCP AGENT", "Tauri · Policy-gated tools", t["amber"]),
        (iso_pt(ox, oy, 74, 18, 76), 758, 108, "RAG + BART NLI", "Wiki / arXiv verifier", t["teal"]),
        (iso_pt(ox, oy, 79, 13, 43), 758, 158, "ViT-B/16 vs CNN", "0.705 F1 · DermaScan", t["indigo"]),
        (iso_pt(ox, oy, 84, 8, 10), 758, 208, "VERITY FORENSICS", "0.994 AUROC · SigLIP2+SRM", t["cyan"]),
    ]
    callouts = []
    for (ax, ay), lx, ly, title, sub, col in tiers_meta:
        mid_x = lx - 14
        callouts.append(
            f'<polyline points="{ax:.1f},{ay:.1f} {mid_x:.1f},{ly:.1f} {lx - 4:.1f},{ly:.1f}" '
            f'fill="none" stroke="{col}" stroke-width="1.2" stroke-opacity="0.85"/>'
        )
        callouts.append(f'<circle cx="{ax:.1f}" cy="{ay:.1f}" r="2.6" fill="{col}"/>')
        callouts.append(
            f'<text x="{lx}" y="{ly - 2}" font-family="{FONT_MONO}" font-size="10.5" font-weight="700" fill="{col}">{esc(title)}</text>'
        )
        callouts.append(
            f'<text x="{lx}" y="{ly + 12}" font-family="{FONT_SANS}" font-size="10" fill="{t["ink_muted"]}">{esc(sub)}</text>'
        )

    # 4 Benchmark chips at bottom left
    chips = [
        (34, "0.994 AUROC", "Verity AI Forensics", t["cyan"], t["cyan_soft"]),
        (166, "0.705 F1", "ViT-B/16 HAM10000", t["indigo"], t["indigo_soft"]),
        (294, "E5 + BART", "Multi-source NLI", t["teal"], t["teal_soft"]),
        (418, "2nd Place", "ARGONYX · Pengu AI", t["amber"], t["amber_soft"]),
    ]
    chip_svg = []
    for cx, metric_txt, sub_txt, fg, bg in chips:
        chip_svg.append(
            f'<g transform="translate({cx}, 232)">'
            f'<rect x="0" y="0" width="122" height="54" rx="8" fill="{bg}" stroke="{fg}" stroke-opacity="0.35" stroke-width="1"/>'
            f'<text x="11" y="23" font-family="{FONT_MONO}" font-size="13.5" font-weight="700" fill="{fg}">{esc(metric_txt)}</text>'
            f'<text x="11" y="41" font-family="{FONT_SANS}" font-size="10.2" fill="{t["ink_sec"]}">{esc(sub_txt)}</text>'
            f'</g>'
        )

    grid_bg_op = "0.22" if is_dark else "0.45"

    return f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}" role="img" aria-labelledby="heroTitle heroDesc">
  <title id="heroTitle">D Venkata Abhishek — Machine Learning and Applied AI</title>
  <desc id="heroDesc">Computer Science undergraduate at BMSIT&amp;M Bengaluru (9.5 CGPA) building forecasting, computer vision, NLI claim verification, and reinforcement learning systems evaluated against baselines on held-out data.</desc>
  <defs>
    <pattern id="bpGrid" width="24" height="24" patternUnits="userSpaceOnUse">
      <path d="M 24 0 L 0 0 0 24" fill="none" stroke="{t['border_subtle']}" stroke-width="0.75" stroke-opacity="{grid_bg_op}"/>
    </pattern>
  </defs>

  <rect x="0.5" y="0.5" width="{W - 1}" height="{H - 1}" rx="14" fill="{t['card']}" stroke="{t['border']}" stroke-width="1"/>
  <rect x="1" y="1" width="{W - 2}" height="{H - 2}" rx="13.5" fill="url(#bpGrid)"/>

  <!-- Right architecture chamber backdrop -->
  <rect x="558" y="16" width="346" height="283" rx="10" fill="{t['panel']}" fill-opacity="{0.55 if is_dark else 0.7}" stroke="{t['border']}" stroke-width="1"/>
  <text x="574" y="37" font-family="{FONT_MONO}" font-size="9.5" font-weight="600" letter-spacing="1.1" fill="{t['ink_muted']}">APPLIED AI SYSTEMS STACK · AXONOMETRIC VIEW</text>

  <!-- Eyebrow pill -->
  <rect x="34" y="28" width="292" height="24" rx="12" fill="{t['panel']}" stroke="{t['border']}" stroke-width="1"/>
  <circle cx="48" cy="40" r="3.8" fill="{t['teal']}"/>
  <text x="60" y="44" font-family="{FONT_MONO}" font-size="10.2" font-weight="600" letter-spacing="0.8" fill="{t['ink_sec']}">MACHINE LEARNING &amp; APPLIED AI</text>

  <!-- Primary identity -->
  <text x="34" y="94" font-family="{FONT_SANS}" font-size="34" font-weight="800" letter-spacing="-0.6" fill="{t['ink']}">D Venkata Abhishek</text>
  <text x="34" y="120" font-family="{FONT_SANS}" font-size="13.5" font-weight="600" fill="{t['cyan']}">B.E. Computer Science &amp; Engineering · BMSIT&amp;M, Bengaluru<tspan font-family="{FONT_MONO}" font-size="12" fill="{t['ink_muted']}"> · 9.5 CGPA ('29)</tspan></text>

  <!-- Evidence-driven thesis -->
  <text x="34" y="156" font-family="{FONT_SANS}" font-size="13.5" fill="{t['ink_sec']}">Building multimodal deepfake forensics, medical computer vision,</text>
  <text x="34" y="177" font-family="{FONT_SANS}" font-size="13.5" fill="{t['ink_sec']}">RAG/NLI claim verification, and policy-gated local MCP agents —</text>
  <text x="34" y="198" font-family="{FONT_SANS}" font-size="13.5" fill="{t['ink_sec']}">calibrated and benchmarked rigorously on unseen held-out data.</text>

  <!-- Benchmark chips -->
  {"".join(chip_svg)}

  <!-- Isometric 3D Observatory Stack -->
  {"".join(grid_lines)}
  {" ".join(iso_layers)}
  {"".join(callouts)}

  <!-- Live telemetry footer inside right chamber -->
  <line x1="574" y1="271" x2="888" y2="271" stroke="{t['border']}" stroke-width="1"/>
  <text x="574" y="288" font-family="{FONT_MONO}" font-size="10" fill="{t['ink_muted']}">LIVE TELEMETRY: {metrics['public_repos']} REPOS · {metrics['total_contribs']} CONTRIBS/YR</text>
</svg>
"""


# ---------------------------------------------------------------------------
# 2. Live Past-Year Contributions Heatmap SVG (920 x 276)
# ---------------------------------------------------------------------------

def render_contributions_year(metrics: Dict[str, Any], t: Dict[str, Any]) -> str:
    W, H = 920, 276
    days = metrics["days"]

    # Organize days into Sunday-anchored week columns (exact GitHub calendar layout)
    weeks: List[List[Optional[Dict[str, Any]]]] = []
    if days:
        first_dt = dt.date.fromisoformat(days[0]["date"])
        # Python weekday: Mon=0..Sun=6 -> Sunday index 0..Saturday 6:
        first_sun_idx = (first_dt.weekday() + 1) % 7
        cur_week: List[Optional[Dict[str, Any]]] = [None] * first_sun_idx
        for d in days:
            cur_week.append(d)
            if len(cur_week) == 7:
                weeks.append(cur_week)
                cur_week = []
        if cur_week:
            while len(cur_week) < 7:
                cur_week.append(None)
            weeks.append(cur_week)

    # Keep most recent 53 columns if > 53
    if len(weeks) > 53:
        weeks = weeks[-53:]

    grid_x0 = 58.0
    grid_y0 = 138.0
    cell = 12.0
    pitch = 15.6

    # Top 4 KPI summary cards
    kpis = [
        ("PAST-YEAR CONTRIBUTIONS", f"{metrics['total_contribs']}", f"{metrics['start_date']} → {metrics['end_date']}", t["cyan"]),
        ("ACTIVE CODING DAYS", f"{metrics['active_days']} days", f"{metrics['active_pct']:.1f}% of year · {metrics['total_contribs']/max(1,metrics['active_days']):.1f}/active day", t["teal"]),
        ("LAST 90 DAYS MOMENTUM", f"{metrics['last_90']} contribs", f"{metrics['last_90_pct']:.1f}% of annual volume ({metrics['last_30']} in 30d)", t["indigo"]),
        ("PEAK VELOCITY & STREAK", f"{metrics['peak_day']['count']} / day", f"Longest streak: {metrics['longest_streak']}d · Peak {metrics['peak_day']['date'][5:]}", t["amber"]),
    ]
    kpi_svg = []
    for i, (lbl, val, sub, col) in enumerate(kpis):
        kx = 24 + i * 220
        kpi_svg.append(
            f'<g transform="translate({kx}, 50)">'
            f'<rect x="0" y="0" width="208" height="62" rx="8" fill="{t["panel"]}" stroke="{t["border"]}" stroke-width="1"/>'
            f'<rect x="0" y="12" width="3" height="38" rx="1.5" fill="{col}"/>'
            f'<text x="13" y="18" font-family="{FONT_MONO}" font-size="9.2" font-weight="600" letter-spacing="0.6" fill="{t["ink_muted"]}">{esc(lbl)}</text>'
            f'<text x="13" y="39" font-family="{FONT_MONO}" font-size="18" font-weight="700" fill="{t["ink"]}">{esc(val)}</text>'
            f'<text x="13" y="54" font-family="{FONT_SANS}" font-size="9.8" fill="{t["ink_sec"]}">{esc(sub)}</text>'
            f'</g>'
        )

    # Month labels along top of heatmap
    month_labels_svg = []
    last_label_x = -999.0
    seen_ym = None
    for wi, wk in enumerate(weeks):
        first_real = next((d for d in wk if d is not None), None)
        if not first_real:
            continue
        ym = first_real["date"][:7]
        if ym != seen_ym:
            seen_ym = ym
            mx = grid_x0 + wi * pitch
            if mx - last_label_x >= 28.0:
                m_abbr = dt.date.fromisoformat(first_real["date"]).strftime("%b")
                month_labels_svg.append(
                    f'<text x="{mx:.1f}" y="{grid_y0 - 7:.1f}" font-family="{FONT_MONO}" font-size="10" fill="{t["ink_muted"]}">{esc(m_abbr)}</text>'
                )
                last_label_x = mx

    # Weekday labels (Mon=1, Wed=3, Fri=5)
    dow_svg = []
    for row_idx, dname in [(1, "Mon"), (3, "Wed"), (5, "Fri")]:
        dy = grid_y0 + row_idx * pitch + 9.5
        dow_svg.append(
            f'<text x="24" y="{dy:.1f}" font-family="{FONT_MONO}" font-size="9.8" fill="{t["ink_muted"]}">{dname}</text>'
        )

    # Heatmap cells using count-calibrated ordered lightness bins (0, 1-2, 3-5, 6-9, 10+)
    cells_svg = []
    for wi, wk in enumerate(weeks):
        cx = grid_x0 + wi * pitch
        for di, d in enumerate(wk):
            if d is None:
                continue
            cy = grid_y0 + di * pitch
            cnt = d["count"]
            if cnt <= 0:
                b = 0
            elif cnt <= 2:
                b = 1
            elif cnt <= 5:
                b = 2
            elif cnt <= 9:
                b = 3
            else:
                b = 4
            fill_c = t["heat"][b]
            strk_c = t["heat_stroke"][b]
            cells_svg.append(
                f'<rect x="{cx:.1f}" y="{cy:.1f}" width="{cell}" height="{cell}" rx="2.6" fill="{fill_c}" stroke="{strk_c}" stroke-width="0.75">'
                f'<title>{esc(d["date"])}: {cnt} contributions</title></rect>'
            )

    # Explicit quantitative legend at bottom
    legend_bins = [("0", 0), ("1–2", 1), ("3–5", 2), ("6–9", 3), ("10+", 4)]
    leg_svg = [
        f'<text x="580" y="261" font-family="{FONT_MONO}" font-size="9.8" fill="{t["ink_muted"]}">DAILY DENSITY:</text>'
    ]
    lx_cur = 678.0
    for lbl, b in legend_bins:
        leg_svg.append(
            f'<rect x="{lx_cur:.1f}" y="251" width="11" height="11" rx="2.4" fill="{t["heat"][b]}" stroke="{t["heat_stroke"][b]}" stroke-width="0.75"/>'
        )
        leg_svg.append(
            f'<text x="{lx_cur + 15:.1f}" y="260.5" font-family="{FONT_MONO}" font-size="9.6" fill="{t["ink_sec"]}">{esc(lbl)}</text>'
        )
        lx_cur += 44.0 if len(lbl) > 1 else 34.0

    return f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}" role="img" aria-labelledby="contribTitle contribDesc">
  <title id="contribTitle">Live GitHub Contributions Over the Past Year — {metrics['total_contribs']} Contributions</title>
  <desc id="contribDesc">53-week daily contribution calendar from {metrics['start_date']} to {metrics['end_date']} showing {metrics['total_contribs']} total contributions across {metrics['active_days']} active coding days.</desc>

  <rect x="0.5" y="0.5" width="{W - 1}" height="{H - 1}" rx="14" fill="{t['card']}" stroke="{t['border']}" stroke-width="1"/>

  <!-- Section Header -->
  <circle cx="32" cy="26" r="4" fill="{t['cyan']}"/>
  <text x="44" y="30" font-family="{FONT_MONO}" font-size="11.5" font-weight="700" letter-spacing="0.9" fill="{t['ink']}">LIVE CONTRIBUTIONS · PAST 365 DAYS</text>
  <text x="{W - 24}" y="30" text-anchor="end" font-family="{FONT_MONO}" font-size="10.2" fill="{t['ink_muted']}">SYNCED {esc(metrics['end_date'])} · AUTO-UPDATED</text>

  <!-- 4 KPI Strip -->
  {"".join(kpi_svg)}

  <!-- Calendar Grid -->
  {"".join(month_labels_svg)}
  {"".join(dow_svg)}
  {"".join(cells_svg)}

  <!-- Footer Note & Quantitative Legend -->
  <text x="58" y="261" font-family="{FONT_SANS}" font-size="10.2" fill="{t['ink_muted']}">Ordered perceptual lightness scale · Distinct zero-activity state · Rolling 53-week window</text>
  {"".join(leg_svg)}
</svg>
"""


# ---------------------------------------------------------------------------
# 3. Live Monthly Progression & Engineering Velocity SVG (920 x 340)
# ---------------------------------------------------------------------------

def render_monthly_progression(metrics: Dict[str, Any], t: Dict[str, Any]) -> str:
    W, H = 920, 340
    is_dark = t["mode"] == "dark"
    monthly = metrics["monthly"]

    max_val = max([m["count"] for m in monthly] + [m["projected"] or 0 for m in monthly] + [20])
    # Nice Y-axis ceiling rounded up to multiple of 20
    y_max = int(((max_val + 19) // 20) * 20)
    if y_max < 80:
        y_max = 80

    chart_x0 = 64.0
    chart_x1 = 884.0
    y_top_axis = 82.0
    y_base = 246.0
    chart_h = y_base - y_top_axis

    # Horizontal gridlines & Y-axis labels
    grid_svg = []
    steps = 4
    for i in range(steps + 1):
        val = round(y_max * i / steps)
        gy = y_base - (val / y_max) * chart_h
        stroke_dash = "" if i == 0 else ' stroke-dasharray="3,4"'
        grid_svg.append(
            f'<line x1="{chart_x0}" y1="{gy:.1f}" x2="{chart_x1}" y2="{gy:.1f}" stroke="{t["border"] if i == 0 else t["grid"]}" stroke-width="{1.2 if i == 0 else 1}"{stroke_dash}/>'
        )
        grid_svg.append(
            f'<text x="{chart_x0 - 10}" y="{gy + 3.5:.1f}" text-anchor="end" font-family="{FONT_MONO}" font-size="10" fill="{t["ink_muted"]}">{val}</text>'
        )

    peak_ym = max(monthly, key=lambda m: m["count"])["ym"]
    col_slot = (chart_x1 - chart_x0) / len(monthly)
    bar_w = 34.0
    dx, dy = 8.0, 5.0

    bars_svg = []
    trend_pts: List[Tuple[float, float]] = []

    for idx, m in enumerate(monthly):
        cx = chart_x0 + idx * col_slot + (col_slot - bar_w) / 2.0
        cnt = m["count"]
        bh = (cnt / y_max) * chart_h if cnt > 0 else 3.0

        if cnt == 0:
            colors = t["bar_zero"]
        elif m["is_current_partial"]:
            colors = t["bar_current"]
        elif m["ym"] == peak_ym:
            colors = t["bar_peak"]
        else:
            colors = t["bar_normal"]

        # Optional dashed wireframe pace cap for current partial month
        if m["is_current_partial"] and m["projected"] and m["projected"] > cnt:
            ph = min(y_max, m["projected"]) / y_max * chart_h
            py_top = y_base - ph
            bars_svg.append(
                f'<rect x="{cx:.1f}" y="{py_top:.1f}" width="{bar_w:.1f}" height="{ph - bh:.1f}" '
                f'fill="{t["amber_soft"]}" fill-opacity="0.45" stroke="{t["amber"]}" stroke-width="1.1" stroke-dasharray="3,2"/>'
            )
            # Extruded top wireframe outline
            w_top = [(cx, py_top), (cx + dx, py_top - dy), (cx + bar_w + dx, py_top - dy), (cx + bar_w, py_top)]
            bars_svg.append(
                f'<polygon points="{fmt_pts(w_top)}" fill="{t["amber_soft"]}" fill-opacity="0.45" stroke="{t["amber"]}" stroke-width="1" stroke-dasharray="3,2"/>'
            )

        bars_svg.append(draw_oblique_bar(cx, y_base, bar_w, bh, dx, dy, colors, t["shadow"], is_dark))

        # Exact numeric value label above bar
        val_y = y_base - bh - dy - 8.5
        if m["is_current_partial"] and m["projected"] and m["projected"] > cnt:
            ph = min(y_max, m["projected"]) / y_max * chart_h
            pace_y = y_base - ph - dy - 6.0
            bars_svg.append(
                f'<text x="{cx + bar_w/2 + dx/2:.1f}" y="{pace_y:.1f}" text-anchor="middle" font-family="{FONT_MONO}" font-size="9.2" font-weight="600" fill="{t["amber"]}">~{m["projected"]}</text>'
            )
            # Put MTD count neatly inside or right at bar top
            mtd_y = min(y_base - 7.0, y_base - bh + 13.0) if bh >= 22 else (y_base - bh - 4.0)
            mtd_fill = "#0D1117" if (bh >= 22 and is_dark) else t["ink"]
            bars_svg.append(
                f'<text x="{cx + bar_w/2:.1f}" y="{mtd_y:.1f}" text-anchor="middle" font-family="{FONT_MONO}" font-size="10.5" font-weight="700" fill="{mtd_fill}">{cnt}*</text>'
            )
        else:
            lbl_fill = t["teal"] if m["ym"] == peak_ym else (t["ink_muted"] if cnt == 0 else t["ink"])
            bars_svg.append(
                f'<text x="{cx + bar_w/2 + dx/2:.1f}" y="{val_y:.1f}" text-anchor="middle" font-family="{FONT_MONO}" font-size="10.8" font-weight="700" fill="{lbl_fill}">{cnt}</text>'
            )

        # Month label + active days pill underneath baseline
        mid_x = cx + bar_w / 2.0
        mo_lbl = m["label"] + ("*" if m["is_current_partial"] else "")
        bars_svg.append(
            f'<text x="{mid_x:.1f}" y="{y_base + 18:.1f}" text-anchor="middle" font-family="{FONT_MONO}" font-size="10.5" font-weight="600" fill="{t["ink_sec"]}">{esc(mo_lbl)}</text>'
        )
        act_d = m["active_days"]
        pill_bg = t["teal_soft"] if m["ym"] == peak_ym else (t["amber_soft"] if m["is_current_partial"] else t["panel"])
        pill_fg = t["teal"] if m["ym"] == peak_ym else (t["amber"] if m["is_current_partial"] else t["ink_muted"])
        bars_svg.append(
            f'<rect x="{mid_x - 18:.1f}" y="{y_base + 25:.1f}" width="36" height="16" rx="4" fill="{pill_bg}" stroke="{t["border_subtle"]}" stroke-width="0.75"/>'
            f'<text x="{mid_x:.1f}" y="{y_base + 36.5:.1f}" text-anchor="middle" font-family="{FONT_MONO}" font-size="9.2" font-weight="600" fill="{pill_fg}">{act_d}d</text>'
        )

        # Active-days trend line point
        ay = y_base - (min(cnt, y_max) / y_max) * chart_h - dy / 2.0
        trend_pts.append((mid_x + dx / 2.0, ay))

    # Smooth polyline connecting monthly progression tops
    trend_svg = (
        f'<polyline points="{fmt_pts(trend_pts)}" fill="none" stroke="{t["indigo"]}" stroke-width="1.6" stroke-opacity="0.65" stroke-dasharray="4,3"/>'
    )

    # Milestone strip at bottom (data-driven summary)
    peak_m = max(monthly, key=lambda m: m["count"])
    cur_m = monthly[-1]
    cur_note = (
        f"{cur_m['full_label']} MTD: {cur_m['count']} in {cur_m['elapsed_days']}d (~{cur_m['projected']}/mo pace)"
        if (cur_m["is_current_partial"] and cur_m["projected"])
        else f"{cur_m['full_label']}: {cur_m['count']} contribs ({cur_m['active_days']} active days)"
    )

    return f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}" role="img" aria-labelledby="progTitle progDesc">
  <title id="progTitle">Monthly Contribution Progression — {monthly[0]['full_label']} to {monthly[-1]['full_label']}</title>
  <desc id="progDesc">12-month progression of GitHub contributions and active coding days, peaking at {peak_m['count']} contributions across {peak_m['active_days']} active days in {peak_m['full_label']}.</desc>

  <rect x="0.5" y="0.5" width="{W - 1}" height="{H - 1}" rx="14" fill="{t['card']}" stroke="{t['border']}" stroke-width="1"/>

  <!-- Header & Legend -->
  <circle cx="32" cy="26" r="4" fill="{t['teal']}"/>
  <text x="44" y="30" font-family="{FONT_MONO}" font-size="11.5" font-weight="700" letter-spacing="0.9" fill="{t['ink']}">MONTHLY PROGRESSION · 12-MONTH VELOCITY &amp; ACTIVE DAYS</text>
  <text x="44" y="49" font-family="{FONT_SANS}" font-size="11.2" fill="{t['ink_sec']}">Rolling 12-month output ({esc(monthly[0]['full_label'])} – {esc(monthly[-1]['full_label'])}) · Bottom pills show active coding days per month</text>

  <!-- Color Key Top Right -->
  <rect x="592" y="20" width="10" height="10" rx="2" fill="{t['cyan']}"/>
  <text x="607" y="29" font-family="{FONT_MONO}" font-size="9.6" fill="{t['ink_sec']}">Monthly Total</text>
  <rect x="696" y="20" width="10" height="10" rx="2" fill="{t['teal']}"/>
  <text x="711" y="29" font-family="{FONT_MONO}" font-size="9.6" fill="{t['ink_sec']}">Peak Month</text>
  <rect x="788" y="20" width="10" height="10" rx="2" fill="{t['amber']}"/>
  <text x="803" y="29" font-family="{FONT_MONO}" font-size="9.6" fill="{t['ink_sec']}">MTD + Pace*</text>

  <!-- Y-Axis Gridlines -->
  {"".join(grid_svg)}

  <!-- Trajectory Guide + 3D Orthographic Columns -->
  {trend_svg}
  {"".join(bars_svg)}

  <!-- Footer Milestone Callout Strip -->
  <rect x="24" y="298" width="{W - 48}" height="28" rx="7" fill="{t['panel']}" stroke="{t['border_subtle']}" stroke-width="1"/>
  <text x="38" y="316" font-family="{FONT_MONO}" font-size="10" font-weight="600" fill="{t['teal']}">PEAK: {esc(peak_m['full_label'].upper())} ({peak_m['count']} · {peak_m['active_days']}d)</text>
  <text x="290" y="316" font-family="{FONT_MONO}" font-size="10" fill="{t['ink_sec']}">Q4 SURGE: {metrics['last_90']} CONTRIBS ({metrics['last_90_pct']:.0f}% OF YEAR)</text>
  <text x="{W - 38}" y="316" text-anchor="end" font-family="{FONT_MONO}" font-size="10" font-weight="600" fill="{t['amber']}">{esc(cur_note)}</text>
</svg>
"""


# ---------------------------------------------------------------------------
# 4. Live GitHub Stats & Codebase Composition SVG (920 x 292)
# ---------------------------------------------------------------------------

def render_github_stats(metrics: Dict[str, Any], t: Dict[str, Any]) -> str:
    W, H = 920, 292
    is_dark = t["mode"] == "dark"

    # Left Panel: 6 core telemetry tiles
    mb_total = metrics["total_bytes"] / (1024.0 * 1024.0)
    stat_tiles = [
        ("PUBLIC REPOS", f"{metrics['public_repos']}", f"{metrics['orig_repos_count']} original · {metrics['fork_repos_count']} forks", t["cyan"]),
        ("ANNUAL OUTPUT", f"{metrics['total_contribs']}", f"{metrics['active_days']} active days tracked", t["teal"]),
        ("STARS EARNED", f"{metrics['total_stars']}", "across ML, CV & agent repos", t["amber"]),
        ("FORKS & REACH", f"{metrics['total_forks']} forks", f"{metrics['followers']} followers · {metrics['following']} following", t["indigo"]),
        ("PYTHON / ML REPOS", f"{metrics['primary_lang_counts'].get('Python', 0) + metrics['primary_lang_counts'].get('Jupyter Notebook', 0)}", "primary ML, RL & RAG codebases", t["teal"]),
        ("SOURCE VOLUME", f"{mb_total:.1f} MB", f"across {metrics['total_langs_count']} languages", t["cyan"]),
    ]

    tiles_svg = []
    for idx, (lbl, val, sub, col) in enumerate(stat_tiles):
        col_i = idx % 2
        row_i = idx // 2
        tx = 24 + col_i * 214
        ty = 56 + row_i * 72
        tiles_svg.append(
            f'<g transform="translate({tx}, {ty})">'
            f'<rect x="0" y="0" width="202" height="62" rx="8" fill="{t["panel"]}" stroke="{t["border"]}" stroke-width="1"/>'
            f'<circle cx="14" cy="16" r="3.2" fill="{col}"/>'
            f'<text x="24" y="19.5" font-family="{FONT_MONO}" font-size="9.4" font-weight="600" letter-spacing="0.5" fill="{t["ink_muted"]}">{esc(lbl)}</text>'
            f'<text x="14" y="41" font-family="{FONT_MONO}" font-size="18.5" font-weight="700" fill="{t["ink"]}">{esc(val)}</text>'
            f'<text x="14" y="55" font-family="{FONT_SANS}" font-size="9.8" fill="{t["ink_sec"]}">{esc(sub)}</text>'
            f'</g>'
        )

    # Right Panel: Stacked Proportion Bar + Ranked Language Rows (showing BOTH byte % and repo counts!)
    rx0 = 474.0
    rw = 422.0

    stacked_segments = []
    cur_x = rx0
    lang_rows = metrics["lang_rows"][:6]
    pct_sum = sum(r["pct"] for r in lang_rows) or 100.0
    for idx, row in enumerate(lang_rows):
        seg_w = (row["pct"] / pct_sum) * rw
        c_pair = LANG_COLORS.get(row["raw_name"], LANG_COLORS["Other"])
        col = c_pair[0] if is_dark else c_pair[1]
        stacked_segments.append(
            f'<rect x="{cur_x:.1f}" y="60" width="{max(2.0, seg_w - 1.5):.1f}" height="14" rx="3" fill="{col}"/>'
        )
        cur_x += seg_w

    rows_svg = []
    for idx, row in enumerate(lang_rows):
        ry = 94 + idx * 30
        c_pair = LANG_COLORS.get(row["raw_name"], LANG_COLORS["Other"])
        col = c_pair[0] if is_dark else c_pair[1]
        bar_max = 142.0
        fill_w = max(4.0, (row["pct"] / 100.0) * bar_max)
        repo_tag = f"{row['repos']} repo{'s' if row['repos'] != 1 else ''}" if row["repos"] > 0 else "tooling"
        rows_svg.append(
            f'<g transform="translate({rx0}, {ry})">'
            f'<circle cx="6" cy="9" r="4.2" fill="{col}"/>'
            f'<text x="18" y="13" font-family="{FONT_SANS}" font-size="11.5" font-weight="600" fill="{t["ink"]}">{esc(row["name"])}</text>'
            f'<rect x="148" y="3" width="{bar_max}" height="11" rx="5.5" fill="{t["panel"]}" stroke="{t["border_subtle"]}" stroke-width="0.75"/>'
            f'<rect x="148" y="3" width="{fill_w:.1f}" height="11" rx="5.5" fill="{col}"/>'
            f'<text x="342" y="12.5" text-anchor="end" font-family="{FONT_MONO}" font-size="10.5" font-weight="700" fill="{t["ink"]}">{row["pct"]:4.1f}%</text>'
            f'<text x="{rw}" y="12.5" text-anchor="end" font-family="{FONT_MONO}" font-size="9.5" fill="{t["ink_muted"]}">({esc(repo_tag)})</text>'
            f'</g>'
        )

    return f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}" role="img" aria-labelledby="statsTitle statsDesc">
  <title id="statsTitle">GitHub Telemetry and Language Distribution — D Venkata Abhishek</title>
  <desc id="statsDesc">{metrics['public_repos']} public repositories, {metrics['total_contribs']} annual contributions, {metrics['total_stars']} stars, with Python/Jupyter powering 15 ML repositories and TypeScript powering 6 interactive systems.</desc>

  <rect x="0.5" y="0.5" width="{W - 1}" height="{H - 1}" rx="14" fill="{t['card']}" stroke="{t['border']}" stroke-width="1"/>
  <line x1="454" y1="20" x2="454" y2="{H - 20}" stroke="{t['border']}" stroke-width="1"/>

  <!-- Left Header -->
  <circle cx="32" cy="28" r="4" fill="{t['indigo']}"/>
  <text x="44" y="32" font-family="{FONT_MONO}" font-size="11.5" font-weight="700" letter-spacing="0.8" fill="{t['ink']}">GITHUB STATS &amp; REPOSITORY TELEMETRY</text>
  {"".join(tiles_svg)}

  <!-- Right Header -->
  <circle cx="482" cy="28" r="4" fill="{t['cyan']}"/>
  <text x="494" y="32" font-family="{FONT_MONO}" font-size="11.5" font-weight="700" letter-spacing="0.8" fill="{t['ink']}">LANGUAGE SHARE (BYTES &amp; PRIMARY REPOS)</text>
  <text x="474" y="50" font-family="{FONT_SANS}" font-size="10.5" fill="{t['ink_muted']}">Python drives ML/RL training &amp; APIs · TypeScript powers Tauri &amp; simulator UIs</text>

  {"".join(stacked_segments)}
  {"".join(rows_svg)}
</svg>
"""


# ---------------------------------------------------------------------------
# 5. Four Clickable Architectural Project Cards (450 x 218 each)
# ---------------------------------------------------------------------------

def render_project_card(
    slug: str,
    eyebrow: str,
    title: str,
    repo_name: str,
    benchmark: str,
    line1: str,
    line2: str,
    tags: List[str],
    accent_key: str,
    metrics: Dict[str, Any],
    t: Dict[str, Any],
) -> str:
    W, H = 450, 218
    accent = t[accent_key]
    accent_soft = t[f"{accent_key}_soft"]
    iso_c = t[f"iso_{accent_key}"]

    repo_meta = metrics["repo_lookup"].get(repo_name, {})
    stars = int(repo_meta.get("stars", 0))
    forks = int(repo_meta.get("forks", 0))
    # Aggregate DermaScan stars if skinlesion card
    if slug == "skinlesion":
        stars = max(
            stars,
            sum(
                int(metrics["repo_lookup"].get(rn, {}).get("stars", 0))
                for rn in ["CNN-vs-Visual_Transformer", "skin-cancer--updated-py3.12", "skin-cancer", "Santhathon"]
            ),
        )
        forks = max(
            forks,
            sum(
                int(metrics["repo_lookup"].get(rn, {}).get("forks", 0))
                for rn in ["CNN-vs-Visual_Transformer", "skin-cancer--updated-py3.12", "skin-cancer", "Santhathon"]
            ),
        )

    # Mini domain-specific isometric 3D figure in top-right corner (x: 356..430, y: 18..86)
    mini_art = []
    ox, oy = 394.0, 56.0
    if slug == "verity":
        # Dual-modality forensic scanner: Image (SigLIP2+SRM) & Text (DeBERTa+Stylometrics) feeding calibrated verdict prism
        mini_art.append(draw_iso_slab(ox, oy, 0, 0, 0, 34, 34, 6, t["bar_zero"]))
        mini_art.append(draw_iso_slab(ox, oy, 3, 18, 6, 13, 13, 11, t["iso_indigo"]))
        mini_art.append(draw_iso_slab(ox, oy, 18, 3, 6, 13, 13, 11, t["iso_teal"]))
        mini_art.append(draw_iso_slab(ox, oy, 10, 10, 19, 15, 15, 13, iso_c))
    elif slug == "skinlesion":
        # 2x2 ViT image patch token grid feeding elevated transformer classification head
        mini_art.append(draw_iso_slab(ox, oy, 2, 2, 0, 14, 14, 7, t["iso_cyan"]))
        mini_art.append(draw_iso_slab(ox, oy, 18, 2, 0, 14, 14, 7, iso_c))
        mini_art.append(draw_iso_slab(ox, oy, 2, 18, 0, 14, 14, 7, iso_c))
        mini_art.append(draw_iso_slab(ox, oy, 18, 18, 0, 14, 14, 7, t["iso_cyan"]))
        mini_art.append(draw_iso_slab(ox, oy, 9, 9, 14, 16, 16, 14, t["iso_amber"]))
    elif slug == "claimverifier":
        # 3 evidence source slabs (Wiki, arXiv, Web) converging into NLI verdict prism
        mini_art.append(draw_iso_slab(ox, oy, 0, 22, 0, 11, 11, 8, t["iso_cyan"]))
        mini_art.append(draw_iso_slab(ox, oy, 11, 11, 0, 11, 11, 8, t["iso_indigo"]))
        mini_art.append(draw_iso_slab(ox, oy, 22, 0, 0, 11, 11, 8, t["iso_cyan"]))
        mini_art.append(draw_iso_slab(ox, oy, 8, 8, 15, 18, 18, 14, iso_c))
    else:
        # Policy-gated MCP hub: isolated context capsules bridged through approval gate core
        mini_art.append(draw_iso_slab(ox, oy, 0, 0, 0, 34, 34, 6, t["bar_zero"]))
        mini_art.append(draw_iso_slab(ox, oy, 2, 20, 6, 10, 10, 10, t["iso_cyan"]))
        mini_art.append(draw_iso_slab(ox, oy, 20, 2, 6, 10, 10, 10, t["iso_teal"]))
        mini_art.append(draw_iso_slab(ox, oy, 10, 10, 8, 15, 15, 20, iso_c))

    # Render tech tags along bottom
    tags_svg = []
    tx = 20.0
    for tg in tags:
        tw = len(tg) * 6.5 + 16.0
        if tx + tw > 372:
            break
        tags_svg.append(
            f'<rect x="{tx:.1f}" y="180" width="{tw:.1f}" height="21" rx="5" fill="{t["panel"]}" stroke="{t["border"]}" stroke-width="0.8"/>'
            f'<text x="{tx + tw/2:.1f}" y="194" text-anchor="middle" font-family="{FONT_MONO}" font-size="9.5" fill="{t["ink_sec"]}">{esc(tg)}</text>'
        )
        tx += tw + 6.0

    meta_badge = f"★ {stars}" + (f" · ⑂ {forks}" if forks else "") if (stars or forks) else "REPO →"

    return f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}" role="img" aria-labelledby="{slug}Title {slug}Desc">
  <title id="{slug}Title">{esc(title)} — {esc(benchmark)}</title>
  <desc id="{slug}Desc">{esc(line1)} {esc(line2)}</desc>

  <rect x="0.5" y="0.5" width="{W - 1}" height="{H - 1}" rx="12" fill="{t['card']}" stroke="{t['border']}" stroke-width="1"/>
  <rect x="0.5" y="0.5" width="4" height="{H - 1}" rx="2" fill="{accent}"/>

  <!-- Mini Isometric Architecture Schematic -->
  <rect x="348" y="14" width="88" height="74" rx="8" fill="{t['panel']}" stroke="{t['border_subtle']}" stroke-width="1"/>
  {" ".join(mini_art)}

  <!-- Header -->
  <text x="20" y="29" font-family="{FONT_MONO}" font-size="9.6" font-weight="700" letter-spacing="0.8" fill="{accent}">{esc(eyebrow)}</text>
  <text x="20" y="53" font-family="{FONT_SANS}" font-size="18.5" font-weight="800" fill="{t['ink']}">{esc(title)}</text>
  <text x="20" y="71" font-family="{FONT_MONO}" font-size="10" fill="{t['ink_muted']}">dabhishek9035-ui/{esc(repo_name)}</text>

  <!-- Benchmark Highlight Pill -->
  <rect x="20" y="96" width="{W - 40}" height="26" rx="6" fill="{accent_soft}" stroke="{accent}" stroke-opacity="0.4" stroke-width="0.9"/>
  <text x="30" y="113" font-family="{FONT_MONO}" font-size="10.6" font-weight="700" fill="{accent}">{esc(benchmark)}</text>

  <!-- Evidence Lines -->
  <text x="20" y="143" font-family="{FONT_SANS}" font-size="11.6" fill="{t['ink_sec']}">{esc(line1)}</text>
  <text x="20" y="161" font-family="{FONT_SANS}" font-size="11.6" fill="{t['ink_sec']}">{esc(line2)}</text>

  <!-- Tech Stack & Repo Action Indicator -->
  {"".join(tags_svg)}
  <text x="{W - 18}" y="194.5" text-anchor="end" font-family="{FONT_MONO}" font-size="10.2" font-weight="700" fill="{accent}">{esc(meta_badge)}</text>
</svg>
"""


def build_readme_telemetry_block(metrics: Dict[str, Any]) -> str:
    """Builds the live collapsible Markdown monthly progression & stats table inside README.md."""
    rows = []
    for m in metrics["monthly"]:
        status = f"MTD ({m['elapsed_days']}/{m['days_in_month']}d · ~{m['projected']} pace)" if (m["is_current_partial"] and m["projected"]) else ("Peak Sprint" if m["count"] == max(x["count"] for x in metrics["monthly"]) and m["count"] > 0 else ("Active" if m["count"] > 0 else "Pre-ramp"))
        bar_blocks = "█" * max(0, round(m["count"] / 5)) or "·"
        rows.append(
            f"| `{m['full_label']}` | **{m['count']}** | `{m['active_days']} days` | `{m['max_day']} / day` | `{bar_blocks}` | {status} |"
        )
    table_md = "\n".join(rows)
    return f"""<!-- LIVE-TELEMETRY:START -->
<details>
<summary><b>View Raw Monthly Progression Table &amp; Live Verification Log ({metrics['start_date']} → {metrics['end_date']})</b></summary>
<br/>

| Month | Contributions | Active Days | Peak Daily | Relative Volume | Phase / Status |
| :--- | ---: | ---: | ---: | :--- | :--- |
{table_md}

> **Live Summary (`{metrics['end_date']}`):** **{metrics['total_contribs']}** contributions over the past 365 days across **{metrics['active_days']}** active coding days · **{metrics['public_repos']}** public repositories (**{metrics['orig_repos_count']}** original) · **{metrics['total_stars']}** total stars · **{metrics['last_90']}** contributions (**{metrics['last_90_pct']:.1f}%**) concentrated in the last 90 days.
</details>
<!-- LIVE-TELEMETRY:END -->"""


def update_readme_live_block(metrics: Dict[str, Any]) -> None:
    if not README_PATH.exists():
        return
    content = README_PATH.read_text(encoding="utf-8")
    pattern = re.compile(r"<!-- LIVE-TELEMETRY:START -->[\s\S]*?<!-- LIVE-TELEMETRY:END -->")
    new_block = build_readme_telemetry_block(metrics)
    if pattern.search(content):
        updated = pattern.sub(new_block, content)
        if updated != content:
            README_PATH.write_text(updated, encoding="utf-8")


def generate_all(use_cache_only: bool = False) -> None:
    snapshot = load_or_fetch_snapshot(use_cache_only=use_cache_only)
    metrics = compute_metrics(snapshot)
    ASSETS_DIR.mkdir(parents=True, exist_ok=True)

    flagship_specs = [
        (
            "verity",
            "MULTIMODAL FORENSICS · IMAGE & DOC AI",
            "Verity — Deepfake Analyser",
            "deep_fake_and_ai_content_detecter",
            "0.994 Image AUROC (96.5% Acc) · 0.972 Text AUROC",
            "Local SigLIP 2 ViT-B/16 + SRM/FFT image forensics & DeBERTa-v3",
            "+ 16-dim stylometrics scanning images, PDF, DOCX & PPTX offline.",
            ["PyTorch", "SigLIP 2", "DeBERTa-v3", "FastAPI"],
            "cyan",
        ),
        (
            "skinlesion",
            "COMPUTER VISION · DOMAIN SHIFT + DEPLOYED APP",
            "Skin Lesion ViT vs. CNN",
            "CNN-vs-Visual_Transformer",
            "ViT-B/16: 83.8% Acc · 0.705 Macro-F1 (0.433 PAD-UFES-20)",
            "Lesion-level HAM10000 splits comparing ResNet-50 & ViT-B/16,",
            "plus shipped DermaScan (EfficientNet-B0, Flask, SQLite).",
            ["PyTorch", "ViT-B/16", "Flask", "SQLite"],
            "indigo",
        ),
        (
            "claimverifier",
            "RAG VERIFICATION · NATURAL LANGUAGE INFERENCE",
            "LLM Claim Verifier",
            "Hallucination-detecter-RAG",
            "Wiki + arXiv + Web → E5 Ranking → BART-MNLI Verdicts",
            "Decomposes LLM responses into atomic claims, ranks passages",
            "with E5 embeddings & scores support/contradiction via NLI.",
            ["Python", "Streamlit", "Transformers", "Gemini"],
            "teal",
        ),
        (
            "pengu",
            "POLICY-GATED AGENT · TAURI & MCP STDIO",
            "Pengu — Desktop MCP Agent",
            "wHACKiest_team_abhiviraam",
            "MCP Stdio Tooling · Context Capsules · Ollama Privacy Mode",
            "React/Tauri desktop companion & Node agent gating Chrome,",
            "Gmail & scoped local files behind exact-action approvals.",
            ["TypeScript", "Tauri/Rust", "MCP", "Ollama"],
            "amber",
        ),
    ]

    for mode_name, theme in THEMES.items():
        (ASSETS_DIR / f"hero-banner-{mode_name}.svg").write_text(
            render_hero_banner(metrics, theme), encoding="utf-8"
        )
        (ASSETS_DIR / f"contributions-year-{mode_name}.svg").write_text(
            render_contributions_year(metrics, theme), encoding="utf-8"
        )
        (ASSETS_DIR / f"monthly-progression-{mode_name}.svg").write_text(
            render_monthly_progression(metrics, theme), encoding="utf-8"
        )
        (ASSETS_DIR / f"github-stats-{mode_name}.svg").write_text(
            render_github_stats(metrics, theme), encoding="utf-8"
        )
        for spec in flagship_specs:
            slug = spec[0]
            (ASSETS_DIR / f"repo-{slug}-{mode_name}.svg").write_text(
                render_project_card(*spec, metrics=metrics, t=theme), encoding="utf-8"
            )

    update_readme_live_block(metrics)
    print(
        f"[ok] Generated 16 dual-theme SVG assets in {ASSETS_DIR} "
        f"({metrics['total_contribs']} contribs, {metrics['public_repos']} repos, {metrics['total_stars']} stars)."
    )


def main() -> None:
    parser = argparse.ArgumentParser(description="Generate live GitHub profile SVG assets.")
    parser.add_argument("--cache-only", action="store_true", help="Render from .cache/github_snapshot.json without network calls.")
    args = parser.parse_args()
    generate_all(use_cache_only=args.cache_only)


if __name__ == "__main__":
    main()
