"""重建10个底栏 PNG 图标。可选开发依赖 Pillow；运行项目不依赖它。"""
from pathlib import Path
from PIL import Image, ImageDraw

root=Path(__file__).resolve().parents[1]/'miniprogram/assets'
root.mkdir(parents=True,exist_ok=True)
for name in ['home','affairs','tasks','assistant','profile']:
    for active in [False,True]:
        im=Image.new('RGBA',(192,192))
        d=ImageDraw.Draw(im)
        color='#16776f' if active else '#7a8799'
        w=10
        def line(points):d.line(points,fill=color,width=w,joint='curve')
        if name=='home':
            line([(28,88),(96,32),(164,88)])
            line([(44,78),(44,157),(78,157),(78,111),(114,111),(114,157),(148,157),(148,78)])
        elif name=='affairs':
            d.rounded_rectangle((40,34,152,160),radius=10,outline=color,width=w)
            line([(68,70),(126,70)]);line([(68,99),(126,99)]);line([(68,128),(107,128)])
        elif name=='tasks':
            d.ellipse((28,28,164,164),outline=color,width=w)
            line([(59,97),(84,122),(135,70)])
        elif name=='assistant':
            d.rounded_rectangle((27,39,165,137),radius=25,outline=color,width=w)
            line([(52,133),(48,162),(88,137)])
            for x in [62,96,130]:d.ellipse((x-5,83,x+5,93),fill=color)
        else:
            d.ellipse((65,28,127,90),outline=color,width=w)
            d.arc((37,106,155,206),180,360,fill=color,width=w)
            line([(38,158),(154,158)])
        im.resize((81,81),Image.Resampling.LANCZOS).save(root/(name+('-active' if active else '')+'.png'))
print('Created 10 navigation icons')
