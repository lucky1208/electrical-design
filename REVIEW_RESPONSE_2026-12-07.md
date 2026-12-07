# 对 CLAUDE/GPT6 代码审计报告的核实与修改计划

> 日期：2026-12-07　对象：`充电桩 储能原理图平台 · 代码审计与评审报告（GPT6 修改版）.docx`
> 方法：逐条在代码/产物中取证，不引用报告结论；可复跑脚本见文末。

---

## 一、核实结论（是否成立）

| # | 报告断言 | 核实结果 | 证据 |
|---|---|---|---|
| 1 | 未布线网络在图上无任何占位标记，读图即"断路" | **成立** | `evse-render.js` 原无任何 `err/unrouted` 渲染逻辑；缺线即不可见 |
| 2 | 他网走线压在别的端子上，靠画跳线弧通过，C03 放行 | **成立** | `evse-geo.js` 1554–1581 行对"穿他网 pin 电点"渲染 `hops`；注释自认"走廊不足时的诚实画法"；C03 只查缺失 hop |
| 3 | 表达方式为点对点长线+跳线弧，交叉量巨大 | **成立**（结构性问题） | 布线器以"每对引脚一根线"为基元；未改表达方式 |
| 4 | 图幅自适应、非 ISO A 系列；A3 上位号字高约 0.5 mm | **成立** | `frameAll` 按内容 `Math.max(..., 2100, ...)` 自增；`TS.tag=11` 单位 ≈2.75 mm@1:1，A3 缩放后约 0.68 mm |
| 5 | 审计"未验证"不计分、告警不阻断，A/PASS 失真 | **成立** | `items.filter(i => i.level !== 'info')` 才计分；`status = blocking.length ? BLOCKED : PASS`，warn 不入 blocking；warn 仅把 S 降 A |
| 6 | 文档基线手写、互相矛盾 | **成立** | README 旧段"B02=38/C03=3""C03=2"与当前值并存；`AUDIT_REPAIR_PLAN.md` 更是 GBK 乱码 + "B02=37/C03=60"与"15条/C03=4"并存 |
| 7 | 发布包带 .git / out_audit(客户规格转储) / nssm 二进制 / 截图 | **成立** | `deploy.zip` 含 `.git/`、`out_audit/`、`nssm/`、`_pdf_geely*`；根目录有 `jietu/liantong/shengcheng/nssm.zip/_search.py` |
| 8 | API 密钥明文存 localStorage | **成立** | `evse-ai.js` 原 `localStorage.setItem(LS, JSON.stringify(c))` 含 `key/searchKey` |
| 9 | B05 极性短路只在网表层，看不到图面接触 | **成立** | B05 用并查集在网表判定；图面压线需几何验证器 |
| 10 | 三套默认方案数字（MWESS 15 未布线、EVSE C03=2 等） | **基本成立** | 数字可复现；但报告基于 `7e31ac3` 之前的版本 |

**额外发现（报告未覆盖）**：GPT6 的提交 `7e31ac3`（"align ACDC module interfaces"）把 AC/DC 组 `top` 的 `N` 去掉、新增 `STOP+/STOP-` 却**未接线**，并把组断路器仍设为 4P → 引入 **9 个悬空引脚**、网数 580→577，使星环从 A/PASS 回退为 B01 阻断。报告写"星环 442/580/580 A/PASS"是基于该提交之前的快照。

**结论：报告的主要技术判断全部成立。** 它不是"数字造假"，而是准确指出"数字本身说明不可交付"。

---

## 二、修改计划（分阶段）

原则：**先诚实 → 再可读 → 再可算 → 最后可交付**。

| 阶段 | 目标 | 关键项 |
|---|---|---|
| **0（本轮已实施）** | 让输出不再误导 | ①三态判定 ②端子压线阻断 ③未布线图面标记+导出水印 ④独立几何验证器 ⑤文档基线脚本化 ⑥发布/密钥卫生 |
| 1（下一轮） | 像不像工程图 | 固定 ISO 图幅、按功能切页、模板化电路块、总线/网络标号、字高≥2.5mm、交叉预算 |
| 2 | 布局/布线算法 | 页面切小后做全局重排 + 协商式拆线重布；目标 B02=C03=C05=C14=C08=0 |
| 3 | 器件与计算绑定 | 受控器件库（型号/额定/Icu/来源 100%）、短路电流/保护配合/压降计算回写 |
| 4 | 配套交付物 | 端子排图、接线表、电缆清册、I/O 清单、绑定型号 BOM、签署栏 |
| 5 | 符号库/追溯/签署 | GB/T 4728 逐符编号、需求追溯矩阵、注册工程师签署 + FAT |

---

## 三、阶段 0 已实施（本轮）

1. **独立几何验证器** `evse-geocheck.js`（新模块，仅读 `devices/nets/wires`）：
   - 端子压线（他网段穿过引脚电点）、穿器件本体、端点落点、正交性、未布线、图幅 ISO 对照；
   - 已接入 `index.html`/`evse-worker.js`/`tests/e2e-scenarios.js`/`scripts/export-mwess.js`；
   - 复跑脚本 `node out_audit/_geocheck_run.js <family>`。
2. **审计三态**：`audit.verdict = { netlist, geometry, deliverable, unverified, warnCritical, reasons }`。
   - `deliverable` 只有在"无阻断 + 交付必需项无未验证/告警"时才为 `YES`；当前四套均为 `REVIEW` 或 `NO`。
   - 界面不再显示单一字母等级，改为 **几何 / 网表 / 可交付** 三标识 + 原因。
3. **端子压线阻断 C15**：独立验证器判定 >0 即 `error`，不再由跳线弧消解。
4. **未布线图面标记**：未布线网络以**红色虚线**画出并标注，页框顶显示红色横幅"本页未完成连接 N 条——非工程交付状态"。
5. **导出水印**：不满足可交付时，导出 SVG 强制打 **NOT FOR CONSTRUCTION**。
6. **B01 悬空引脚**维持阻断（支持显式 NC 豁免）；**B05 极性短路**维持阻断。
7. **文档基线脚本化**：README 删除所有手写基线数字，统一指向 `docs/audit-status.md`（由 `npm run audit:update` 生成、`npm test` 校验）。
8. **发布/密钥卫生**：新增 `.gitattributes`（LF 归一）、`scripts/pack-release.ps1`（干净打包，排除 .git/out_audit/nssm/截图/规格转储）；AI Key 改存 `sessionStorage`（关闭标签即清除），并迁移旧 localStorage 残留。
9. **修复 GPT6 回归**：AC/DC 组 STOP+/STOP- 接入安全使能母排（WSC）与 0V 回线（WRTN）；组断路器改 3P（模块无 N）；调整 AC 页行距以消除因此引入的未布线。

**阶段 0 验收（本轮实测）**：星环/分组 **0 未布线、0 端子压线、0 穿体、0 悬空**；三态判定的 `deliverable` 如实为 `REVIEW`（因 B07 额定值、E 符号规范未验证）。

---

## 四、仍未解决（阶段 1–5，需下一轮）

1. **图幅/字高/表达方式**：仍自适应图幅、点对点长线、大量跳线弧。这是"像不像工程图"的核心，需阶段 1。
2. **MWESS 15 条未布线 + 数千交叉**：需阶段 2 协商式布线 + 页面切小。
3. **EVSE 残留 C03/C05/C14**：局部几何，需阶段 2。
4. **器件额定值/来源全未知（B07）**、无短路电流/保护配合计算：需阶段 3。
5. **无端子排图/接线表/电缆清册/签署**：需阶段 4–5。
6. 报告提到的 EVSE/MWESS 确定性、DXF 在 CAD 中打开、计算模块公式复核：本轮未做。

---

## 五、复跑取证

```bash
node out_audit/_geocheck_run.js starring   # 独立几何验证（压线/穿体/未布线/图幅）
node out_audit/_geocheck_run.js grouping
node out_audit/_pro_audit.js starring      # 悬空/线圈/极性短路
npm run audit:update                       # 重新生成 docs/audit-status.md 与基线
npm test                                   # 含 C15 + 三态
```
