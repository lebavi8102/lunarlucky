# Tạo bản VUÔNG của ảnh báo giá cho thẻ lướt ngang trên Messenger (giữ nguyên cả ảnh, chỉ nới 2 bên, không cắt).
# Chạy lại mỗi khi thêm/sửa ảnh trong public/img/bao-gia:  python scripts/anh-vuong-bao-gia.py
import glob, os
from PIL import Image, ImageFilter

goc = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public', 'img')
files = glob.glob(os.path.join(goc, 'bao-gia', '*', '*.jpg'))
for f in files:
    im = Image.open(f).convert('RGB')
    w, h = im.size
    trai = (h - w) // 2
    phai = h - w - trai
    nen = Image.new('RGB', (h, h))
    # 2 dải bên: kéo giãn mép ảnh rồi làm mờ để liền nền
    nen.paste(im.crop((0, 0, 6, h)).resize((trai, h)).filter(ImageFilter.GaussianBlur(6)), (0, 0))
    nen.paste(im.crop((w - 6, 0, w, h)).resize((phai, h)).filter(ImageFilter.GaussianBlur(6)), (trai + w, 0))
    nen.paste(im, (trai, 0))
    ra = os.path.join(goc, 'bao-gia-vuong', os.path.basename(os.path.dirname(f)), os.path.basename(f))
    os.makedirs(os.path.dirname(ra), exist_ok=True)
    nen.resize((1080, 1080), Image.LANCZOS).save(ra, quality=86, optimize=True, progressive=True)
print(len(files), 'ảnh vuông')
