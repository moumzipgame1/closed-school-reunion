# 화면용 가벼운 그림 만들기: assets/img/*.png → assets/img/web/*.webp
# 사용법: python3 tools/optimize_images.py   (게임 폴더에서 실행, Pillow 필요)
# 원본 PNG는 그대로 둔다. web 폴더에 없는 그림은 게임이 PNG로 대신 불러온다.
import os
from PIL import Image

src = os.path.join(os.path.dirname(__file__), '..', 'assets', 'img')
out = os.path.join(src, 'web')
os.makedirs(out, exist_ok=True)
total = 0
for f in sorted(os.listdir(src)):
    if not f.endswith('.png'):
        continue
    im = Image.open(os.path.join(src, f))
    name = f[:-4] + '.webp'
    if f.startswith('i'):  # 아이템 아이콘: 투명 배경 유지
        im.convert('RGBA').save(os.path.join(out, name), 'WEBP', quality=88, method=6)
    else:
        im = im.convert('RGB')
        if im.width > 1280:
            im = im.resize((1280, round(im.height * 1280 / im.width)), Image.LANCZOS)
        im.save(os.path.join(out, name), 'WEBP', quality=80, method=6)
    total += os.path.getsize(os.path.join(out, name))
print('webp', len(os.listdir(out)), '장,', round(total / 1e6, 1), 'MB')
