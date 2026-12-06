from pathlib import Path
import argparse
from PIL import Image, ImageDraw, ImageFont

root = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser()
parser.add_argument('--version', default='0.2.0')
parser.add_argument('--folder', default='')
args = parser.parse_args()
directory = root / 'docs' / 'android-preview' / args.folder
screens = directory / 'screenshots'
font_path = 'C:/Windows/Fonts/msyh.ttc'
title_font = ImageFont.truetype(font_path, 28)
label_font = ImageFont.truetype(font_path, 16)
small_font = ImageFont.truetype(font_path, 13)


def board(filename, title, subtitle, items, width, height):
    gap, margin = 24, 32
    canvas = Image.new('RGB', (margin * 2 + width * len(items) + gap * (len(items) - 1), 120 + height + 60), '#E9EDF2')
    draw = ImageDraw.Draw(canvas)
    draw.text((margin, 22), title, fill='#24252A', font=title_font)
    draw.text((margin, 69), subtitle, fill='#686D78', font=small_font)
    for index, (file, label) in enumerate(items):
        source = Image.open(screens / file).convert('RGBA')
        source.thumbnail((width, height), Image.Resampling.LANCZOS)
        image = Image.new('RGB', (width, height), '#E9EDF2')
        source_mask = Image.new('L', source.size, 0)
        ImageDraw.Draw(source_mask).rounded_rectangle((0, 0, source.width - 1, source.height - 1), radius=20, fill=255)
        from PIL import ImageChops
        source_mask = ImageChops.multiply(source_mask, source.getchannel('A'))
        image.paste(source.convert('RGB'), ((width - source.width) // 2, (height - source.height) // 2), source_mask)
        x = margin + index * (width + gap)
        mask = Image.new('L', (width, height), 0)
        ImageDraw.Draw(mask).rounded_rectangle((0, 0, width - 1, height - 1), radius=20, fill=255)
        canvas.paste(image, (x, 120), mask)
        draw.text((x, 120 + height + 14), label, fill='#41424A', font=label_font)
    canvas.save(directory / filename)
    print(directory / filename)


board('overview.png', f'成绩册 · {args.version}', '中性背景 · 纯图标导航 · 玻璃折射  /  Android 模拟器截图', [
    ('compact-home.png', '首页'), ('compact-scores.png', '成绩档案'),
    ('compact-home-dark.png' if args.version == '0.3.0' else 'compact-iris-dark.png', '深色'), ('compact-appearance-light.png' if args.version == '0.3.0' else 'compact-theme-light.png', '外观设置'),
], 300, 667)
board('pad-overview.png', '成绩册 · Pad', '宽屏双栏 · 学生列表与明细并排 · 侧边图标导航  /  Android 模拟器截图', [
    ('expanded-landscape-home.png', '学习概览与历次趋势'),
    ('expanded-landscape-teacher-detail.png', '教师视角 · 学生与学科明细'),
], 720, 480)
