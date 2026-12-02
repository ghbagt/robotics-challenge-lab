"""Rebuild the course figure from the digest-checked historical slalom projection."""

import argparse
import csv
import hashlib
import json
import math
import os
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
ARCHIVE = ROOT / "content/kit-releases/competition/1.0.2/fixtures/archive"
OUTPUT = ROOT / "public/assets/lessons/source-slalom-camera-trace.png"
os.environ.setdefault("MPLCONFIGDIR", str(ROOT / ".runtime/slalom-plot-cache"))

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.font_manager import FontProperties, fontManager
from matplotlib.lines import Line2D


def projection():
    provenance = json.loads((ARCHIVE / "provenance.json").read_text(encoding="utf-8"))
    for name, expected in provenance["projected_sha256"].items():
        if hashlib.sha256((ARCHIVE / name).read_bytes()).hexdigest() != expected:
            raise ValueError(f"Projection digest mismatch: {name}")
    with (ARCHIVE / "distances.csv").open(encoding="utf-8", newline="") as source:
        rows = list(csv.DictReader(source))
    events = [json.loads(line) for line in (ARCHIVE / "events.jsonl").read_text(encoding="utf-8").splitlines()]
    return provenance, rows, [event for event in events if event["event"] == "turn_threshold_confirm_done"]


def choose_font(path):
    if path and path.is_file():
        fontManager.addfont(path)
        return FontProperties(fname=path).get_name()
    names = {item.name for item in fontManager.ttflist}
    for name in ("Microsoft YaHei", "Noto Sans CJK SC", "PingFang SC"):
        if name in names:
            return name
    raise ValueError("Supply a Chinese font file with --font")


def draw(font):
    provenance, rows, windows = projection()
    ink, muted, trace, rejected, grid = "#15324c", "#47647a", "#1f5984", "#aa472b", "#d5e2ed"
    background, sample = "#f4f8fb", "#749ab6"
    plt.rcParams.update({"font.family": font, "axes.unicode_minus": False})
    figure = plt.figure(figsize=(12, 8.2), facecolor=background)
    layout = figure.add_gridspec(2, 2, height_ratios=[1.28, 1], left=.115, right=.946,
                                top=.765, bottom=.09, wspace=.23, hspace=.43)
    figure.text(.055, .948, "小派绕桩 · 测距与转向确认", color=ink, fontsize=25, fontweight="bold")
    figure.text(.057, .894, f"{provenance['run_local_date']} 实训归档  /  {len(rows)} 条测距记录 · {len(windows)} 次转向确认",
                color=muted, fontsize=13)
    legend = [Line2D([], [], marker="o", ls="", color=sample, markersize=7, label="接受的原始样本"),
              Line2D([], [], marker="x", ls="", color=rejected, markersize=8, label="拒绝的原始样本"),
              Line2D([], [], color=trace, lw=2.1, label="滤波距离")]
    figure.legend(handles=legend, loc="upper left", bbox_to_anchor=(.049, .865), frameon=False,
                  ncol=3, fontsize=12, labelcolor=muted, columnspacing=1.85, handletextpad=.65)

    def style(axis, grid_axis):
        axis.set_facecolor("white")
        axis.grid(axis=grid_axis, color=grid, linewidth=.8, alpha=.85, zorder=0)
        axis.tick_params(colors=muted, labelsize=11, length=0, pad=5)
        for key in ("top", "right"):
            axis.spines[key].set_visible(False)
        for key in ("left", "bottom"):
            axis.spines[key].set_color("#9eb8cd")

    ceiling = math.ceil(max(float(row["raw_distance_cm"]) for row in rows) / 50) * 50
    for column, (target, title) in enumerate((("red", "红桩段"), ("blue", "蓝桩段"))):
        segment = [row for row in rows if row["target"] == target]
        accepted = [row for row in segment if row["filter_accepted"] == "True"]
        refused = [row for row in segment if row["filter_accepted"] == "False"]
        axis = figure.add_subplot(layout[0, column])
        style(axis, "y")
        axis.plot([float(row["time_ms"]) / 1000 for row in segment],
                  [float(row["filtered_distance_cm"]) for row in segment], lw=2, color=trace, zorder=2)
        for points, marker, color, size in ((accepted, "o", sample, 26), (refused, "x", rejected, 46)):
            axis.scatter([float(row["time_ms"]) / 1000 for row in points], [float(row["raw_distance_cm"]) for row in points],
                         marker=marker, color=color, s=size, linewidths=1.5, zorder=3)
        axis.set_title(f"{title}  {len(accepted)} / {len(segment)} 帧接受", loc="left", pad=13, color=ink, fontsize=16, fontweight="bold")
        axis.set_xlabel("距软件开局（s）", color=muted, labelpad=5, fontsize=11)
        if column == 0:
            axis.set_ylabel("相机前向距离（cm）", color=muted, labelpad=7, fontsize=11)
        axis.set_ylim(30, ceiling)
        axis.set_yticks(range(50, ceiling + 1, 50))
        axis.margins(x=.07)

    axis = figure.add_subplot(layout[1, :])
    style(axis, "x")
    axis.set_title("转向确认窗  /  最大样本与当时的上限", loc="left", color=ink, fontsize=16, fontweight="bold", pad=12)
    axis.set_yticks([2, 1, 0], ["红桩 · 第一次", "红桩 · 第二次", "蓝桩 · 第一次"])
    axis.set_xlim(66, 156)
    axis.set_ylim(-.53, 2.58)
    axis.set_xticks(range(70, 151, 10))
    axis.set_xlabel("距离（cm）", color=muted, labelpad=7, fontsize=11)
    for y, event in zip((2, 1, 0), windows, strict=True):
        maximum = event["max_sample_cm"]
        cap = event["threshold_cm"] + event["margin_cm"]
        color = trace if event["confirmed"] else rejected
        axis.hlines(y, min(maximum, cap), max(maximum, cap), color="#b6c6d4", lw=4, zorder=2)
        axis.scatter(maximum, y, color=color, marker="o", s=49, zorder=3)
        axis.scatter(cap, y, color=muted, marker="|", s=340, linewidths=2.4, zorder=4)
        axis.text(153, y, f"{maximum:.2f} / {cap:.0f} · {'确认' if event['confirmed'] else '未确认'}",
                  ha="right", va="center", color=color, fontsize=11,
                  bbox={"facecolor": "white", "edgecolor": "none", "pad": 1})
    figure.savefig(OUTPUT, dpi=150, facecolor=background)
    plt.close(figure)


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--font", type=Path, default=Path("C:/Windows/Fonts/msyh.ttc"), help="Path to a Chinese font file")
    draw(choose_font(cli.parse_args().font))
