# -*- coding: utf-8 -*-
import sys, io, os
sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8')
ROOT = r'D:\储能智能体\pile&ess\schematic'
OUT = os.path.join(ROOT, 'deploy', 'out_audit')
from pypdf import PdfReader
pdf = os.path.join(ROOT, '吉利智充C12-2.0系统架构_全套2.pdf')
r = PdfReader(pdf)
print('PDF pages:', len(r.pages))
txt = []
for i, p in enumerate(r.pages):
    t = p.extract_text() or ''
    txt.append('===== PAGE %d =====\n' % (i+1) + t)
full = '\n'.join(txt)
open(os.path.join(OUT, '_pdf_geely2.txt'), 'w', encoding='utf-8').write(full)
print('total chars:', len(full))
for kw in ['分组', '分配', '组架构', '接触器', 'DCDC', 'DC/DC', '簇', '星环', '架构', '重构', '灵活']:
    print('kw', kw, 'count', full.count(kw))