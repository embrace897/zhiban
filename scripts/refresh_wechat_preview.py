"""用官方工具刷新预览二维码；不会延长微信平台自身的二维码有效期。

python scripts/refresh_wechat_preview.py
生成文件默认写入已被Git忽略的server/data/preview，不上传或发布二维码。
"""
import argparse
from pathlib import Path
import subprocess
import sys


def main():
    root = Path(__file__).resolve().parents[1]
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--cli', type=Path, default=Path('D:/微信web开发者工具/cli.bat'))
    parser.add_argument('--output-dir', type=Path, default=root/'server/data/preview')
    args = parser.parse_args()
    if not args.cli.is_file():
        parser.error('未找到官方CLI，请通过--cli指定已安装的cli.bat路径')
    output = args.output_dir.resolve()
    output.mkdir(parents=True, exist_ok=True)
    image = output/'defense-preview.png'
    # Windows批处理由cmd调用；参数均来自本机命令行及固定项目路径。
    command = [str(args.cli), 'preview', '--project', str(root/'miniprogram'),
               '--qr-format', 'image', '--qr-output', str(image),
               '--info-output', str(output/'build-info.json')]
    result = subprocess.run(command, cwd=root)
    if result.returncode:
        return result.returncode
    print('预览二维码：'+str(image))
    print('请以微信工具提示为准；此命令只刷新二维码，不改变后端截止时间。')
    return 0


if __name__ == '__main__':
    sys.exit(main())
