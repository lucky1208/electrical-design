# -*- coding: utf-8 -*-
import sys, io, os
sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8')
ROOT = r'D:\储能智能体\pile&ess\schematic'
OUT = os.path.join(ROOT, 'deploy', 'out_audit')

# PDF
from pypdf import PdfReader
pdf = os.path.join(ROOT, '吉利智充C12-2.0系统架构_全套.pdf')
r = PdfReader(pdf)
print('PDF pages:', len(r.pages))
txt = []
for i, p in enumerate(r.pages):
    t = p.extract_text() or ''
    txt.append(t)
full = '\n'.join(txt)
open(os.path.join(OUT, '_pdf_geely.txt'), 'w', encoding='utf-8').write(full)
print('PDF total chars:', len(full))
# search keywords
for kw in ['星环', '环形', '环网', 'SST', '架构', '拓扑']:
    cnt = full.count(kw)
    print('kw', kw, 'count', cnt)

# DOCX
from docx import Document
dx = os.path.join(ROOT, '兆瓦极充产品系统方案_完整版.docx')
d = Document(dx)
paras = [p.text for p in d.paragraphs]
dtxt = '\n'.join(paras)
# tables
for tb in d.tables:
    for row in tb.rows:
        dtxt += '\n' + ' | '.join(c.text for c in row.cells)
open(os.path.join(OUT, '_docx_mwess.txt'), 'w', encoding='utf-8').write(dtxt)
print('DOCX chars:', len(dtxt))
for kw in ['星环', '环形', '环网', 'SST', '架构']:
    print('docx kw', kw, 'count', dtxt.count(kw))