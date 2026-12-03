---
name: mp-panorama-assets
description: >-
  蛋宝宝破壳起居室 / 小程序三屏全景资源的性价比压缩规范：逻辑画布 2823×1672，线上降采样 +
  JPEG Q82 不透明底图 + pngquant PNG 透明层。在导出/替换 living-room-dress/panoramas、对齐 wxapp 包体、
  或核对「小程序三屏全景 · Q82」标准时使用；与 AGENTS.md 角色 PNG 规范互补（全景底图可用不透明 JPG）。
---

# 小程序三屏全景 · 性价比资源规范

## 何时使用

- 新增或替换 `living-room-dress/panoramas/` 下卧室/起居室全景、时段底图、动作全景。
- 对照导出器文案：**小程序三屏全景 · 2823×1672 · Q82**，但**线上不进全尺寸无损母版**。
- 审查包体：单张过大、床头/窗纱发糊、或误用 `.webp`。

## 心智模型（必读）

| 层 | 含义 |
|----|------|
| **逻辑画布** | 代码里 `PANO_W = 2823`、`PANO_H = 1672`（`living-room-dress/app.js`）；热区、锚点、三屏圆点均按此坐标。 |
| **设计母版** | 可在仓库外或 `assets/work/` 保留 **2823×1672** 源图，用于再导出；**默认不打进 wxapp 分包**。 |
| **线上资源** | 同宽高比降采样 + 有损但可控编码，运行时 `scale = max(trackW/2823, trackH/1672)` 铺满。 |

宽高比固定：**2823 ÷ 1672 ≈ 1.6884**（允许 ±1px 取整）。

## 分层编码策略

### 1. 不透明全景底图（优先）

**适用**：`cozy_room_day.jpg`、`cozy_room_night.jpg`、`cozy_room_night_lit.jpg`，以及**无透明通道**的整图动作全景。

| 项 | 规范 |
|----|------|
| 格式 | **JPEG**，progressive（`-progressive` / `jpegtran -progressive`） |
| 分辨率 | 宽 **2048×1212**（推荐）或 **1880×1112**（更省体积） |
| 质量 | **Q82**（对齐「小程序推荐」）；体积仍超限时先试 **Q80**，勿低于 **Q76** |
| 体积目标 | 单张 **200–512 KB**；理想 **350–500 KB** @2048 宽 |

### 2. 透明 / 叠层资源

**适用**：`empty_{day,sunset,night}.png`、带 Alpha 的模组、角色 sleep patch、窗台道具等。

| 项 | 规范 |
|----|------|
| 格式 | **PNG**，仅允许 `pngquant` 压缩（**严禁 `.webp`**，见根目录 `AGENTS.md`） |
| 命令 | `pngquant --quality=80-95 --speed=3 --strip --force --output <out> <in>` |
| 分辨率 | 默认 **1352×800**（0.48× 逻辑宽）；床头纹理/细线不稳时升到 **1880×1112** |
| 失败回退 | 一次失败后可用 `--quality=70-95` 重试（与 `prepare_scene_assets.py` 一致） |
| 体积目标 | 单张 **400–900 KB**；透明图 >512 KB 时先缩尺寸再 quant，勿盲目拉低 quality 下限 |

### 3. 动作全景（`jade-rabbit/`、`boon-koi/`）

- 整张不透明：与 **§1 JPG Q82** 相同档位与比例。
- 含透明边缘或绿幕抠图：与 **§2 PNG quant** 相同；母图流程见 `docs/CHARACTER_OUTFIT_DESIGN.md` / `chroma-transparent-character-png`。

## 禁止与例外

- **禁止** 线上全景使用 WebP；**禁止** 引用 `archive/` 内历史 `.webp`。
- **禁止** 为省体积把**主卧室不透明底图**压到 **1352** 宽（易糊床头、百叶、床品）。
- **例外**：不透明全景底图可用 **JPG**；玉兔/锦鲤装扮、缩略图、贴纸仍 **100% `assets/shared/png/`**（`AGENTS.md`）。

## 验收清单（每张必过）

1. **比例**：`width/height` ∈ [1.687, 1.690]。
2. **体积**：≤ **512 KB**（主底图）；若在 **200–400 KB** 且肉眼清晰，优先保留。
3. **真机**：微信内三屏各扫一眼——**左：原木床/床头灯 · 中：书桌软木垫 · 右：纱帘大窗**；无色带、无锯齿白边。
4. **代码**：`index.html` / `app.js` 引用路径存在；单测 `living-room-dress/tests/clock-and-rig.test.mjs` 仍通过。

## 常用命令

### 检查尺寸与体积

```bash
file living-room-dress/panoramas/cozy_room_day.jpg
ls -lh living-room-dress/panoramas/cozy_room_day.jpg
python3 - <<'PY'
from pathlib import Path
p = Path("living-room-dress/panoramas/cozy_room_day.jpg")
# 无 PIL 时用 file 输出；有 PIL 时：
try:
    from PIL import Image
    im = Image.open(p)
    print(p.name, im.size, "ratio", round(im.size[0]/im.size[1], 4))
except ImportError:
    print("install pillow or read `file` output")
PY
```

### 从不透明母版导出 2048 JPG Q82（示例：ImageMagick）

```bash
magick input_2823x1672.png \
  -resize 2048x1212 \
  -quality 82 -sampling-factor 4:2:0 -strip \
  living-room-dress/panoramas/cozy_room_day.jpg
```

无 ImageMagick 时可用 `ffmpeg -q:v` 近似，或 `cjpeg -progressive -quality 82`（libjpeg）。

### 缩放 + pngquant（透明全景）

```bash
magick input_2823x1672.png -resize 1352x800! /tmp/pano_rgba.png
pngquant --quality=80-95 --speed=3 --strip --force \
  --output living-room-dress/panoramas/empty_day.png /tmp/pano_rgba.png
```

### 仓库内批量脚本入口

- 场景空壳与道具：`living-room-dress/prepare_scene_assets.py`（默认 `PANO_W,PANO_H = 1352,800`）。
- 模组与床头钟：`living-room-dress/prepare_modular_rig_and_clock.py`（逻辑 **2823×1672** 坐标抠图）。

修改脚本中的 `pngquant` 默认时：**全景透明层统一为 `80-95`**，与角色资产一致；主 JPG 不在此脚本内时用 §1 单独导出。

## 与导出器 UI 的关系

导出器若显示「**全景输出 2823×1672，固定 Q82；PNG 无损**」：

- 视为 **设计母版 / 导出入口** 说明。
- **线上交付** = 本 skill 的 **2048 JPG Q82 + 半幅 quant PNG**；在 PRD 或 commit message 中写一句即可，避免与工具文案矛盾。

## Agent 执行顺序

1. 确认资源类型（不透明底图 / 透明全景 / 角色 PNG）→ 套用 §1 或 §2。
2. 跑验收清单 → `npm test` 或 `node --test living-room-dress/tests/clock-and-rig.test.mjs`（若环境已有 Node）。
3. 不修改 `PANO_W`/`PANO_H` 逻辑常量，除非产品明确要求改坐标系。
4. 提交前：`git grep -i '\.webp' -- living-room-dress index.html` 应为空（活跃路径）。

## 相关文档

- 根目录 `AGENTS.md` — 角色与 catalog 必须 PNG
- `docs/prd/0002-living-room-fitting-and-postcard.md` — 三屏全景产品与坐标
- `living-room-dress/README.md` — 场景资源目录说明