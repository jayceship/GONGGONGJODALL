"""테스터 매뉴얼(docs/이거를 읽어보세영.md)을 그림이 들어간 HTML 한 파일로 만든다.
사용: python scripts/build-manual.py [출력경로]
"""
import base64
import re
import sys
from pathlib import Path

import markdown

root = Path(__file__).resolve().parent.parent
src = root / "docs" / "이거를 읽어보세영.md"
out = Path(sys.argv[1]) if len(sys.argv) > 1 else root / "release" / "BIDORA_manual_v1.2.1.html"

body = markdown.markdown(src.read_text(encoding="utf-8"), extensions=["tables", "fenced_code"])


def embed(m: re.Match) -> str:
    path = (src.parent / m.group(1)).resolve()
    data = base64.b64encode(path.read_bytes()).decode("ascii")
    return f'src="data:image/png;base64,{data}"'


body = re.sub(r'src="([^"]+\.png)"', embed, body)

css = """
body{margin:0;background:#f3f6fa;color:#14213a;font:15px/1.7 "Malgun Gothic","맑은 고딕","Segoe UI",sans-serif}
main{max-width:860px;margin:0 auto;background:#fff;padding:40px 48px 64px;min-height:100vh;box-sizing:border-box}
h1{font-size:28px;color:#0e1f3d;margin:0 0 4px}
h1+p{color:#6b778d;margin-top:0}
h2{font-size:20px;color:#0e1f3d;margin:36px 0 12px;padding-top:8px}
h3{font-size:16px;margin:26px 0 8px;color:#173da8}
hr{border:0;border-top:1px solid #e6ebf2;margin:32px 0}
table{border-collapse:collapse;width:100%;margin:12px 0;font-size:14px}
th,td{border:1px solid #d6dde8;padding:7px 10px;text-align:left;vertical-align:top}
th{background:#f3f6fa}
code{background:#eef2f8;padding:1px 5px;border-radius:3px;font-family:Consolas,monospace;font-size:13px}
pre{background:#0e1f3d;color:#e8eefc;padding:12px 14px;border-radius:4px;overflow:auto}
pre code{background:none;color:inherit;padding:0}
img{max-width:100%;border:1px solid #d6dde8;border-radius:4px;margin:8px 0}
strong{color:#0e1f3d}
@media print{body{background:#fff}main{padding:0}h2{break-after:avoid}img{break-inside:avoid}}
"""

html = f"""<!DOCTYPE html>
<html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>이거를 읽어보세영 — BIDORA 테스터 안내서</title><style>{css}</style></head>
<body><main>{body}</main></body></html>
"""
out.parent.mkdir(parents=True, exist_ok=True)
out.write_text(html, encoding="utf-8")
print(f"{out} ({out.stat().st_size // 1024} KB)")
