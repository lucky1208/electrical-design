# EVSE 残余几何缺陷修复记录（2026-12-27）

承接 [`CLAUDE_FIX_VERIFICATION_2026-12-26.md`](CLAUDE_FIX_VERIFICATION_2026-12-26.md)：Claude 合并后 EVSE 默认场景仍阻断
`C05 / C14 / C15`。本轮针对这三项做通用后处理修复（不改网表、不改布局），并如实记录剩余项。

## 改动

`evse-geo.js` 新增 `postFixDoglegs(design)`（在 evse 分支 `applyNetLabels(d)` 之后、`applyISO(d)` 之前调用）：

- 用 `EVSE_GEOMCHECK.check(design)` 定位端子压线（pinCrossings）与电源旗标穿体（bodyCrossings）对应的 wire；
- 对相关 wire 的端点，按**引脚朝外方向**生成 L 形 dogleg 候选（L=10/18/24/36/50，两种连接形状）；
- 每条候选：先用廉价 geocheck 预筛（只有目标计数下降才继续），再 `repairVec`（audit）做硬指标计数验收：
  目标计数下降且 C02/C03/C05/C07/C10–C14 等硬指标及端点/正交不恶化才采用，否则从快照原样回退；
- 若候选仅新增 C05 相邻间距冲突，调用 `separateParallel` 让邻线让位后复验（成功才保留，失败整体回退）；
- 仅作用于 `family==='evse'`；其它三个架构不受影响。`postFixDoglegs` 已导出以便测试/复核。

## 效果（EVSE 默认 246 器件 / 355 网络）

| 指标 | Claude 合并后 | 本轮后 |
|---|---:|---:|
| C15 端子压线（pinCrossings） | 7 | **0** |
| C15 穿器件本体（bodyCrossings） | 8 | **4** |
| C05 过近/重叠 | 2 对 | **1 对** |
| C14 共线重叠 | 1 组 | 1 组（未变，见下） |
| C08 压文字（warn） | 21 | 20 |
| C16 单页交叉（warn） | 150 | 151 |
| C03 | pass | pass（151 处交叉均有跨越标记） |
| F06 | pass | pass（29/29） |

`postFixDoglegs` 共接受 8 次候选修改（5 条端子压线路径全部消除；其余为穿旗标路径改善）。阻断项仍为 C05、C14、C15，**尚未从 D 级转为可交付**。

## 仍未解决

1. **C05/C14 — QS1 输出端 N 极两个分支（W-N026 / W-N040）共线 30px**：
   QS1 的 4 个输出脚（L1/L2/L3/N）各要同时连 QF1 和 FE1（EMC 支路），4 条支路要到 338/330/322/314 的
   4 条通道，共用引脚“逃逸段”允许 ≤ ESC+MIN_CLEAR = 22px，而 4 条 lane 间距 8 需要 22.5px（差 0.5px）；
   N 极只能排到 338（重叠 30px）。试过：把某条 lane 上移会与邻 lane 撞（C05），从 pin8 向上出线会被
   C11/C12/C13 禁布区拦，绕左/右与 C05 冲突。属**布局硬约束**，需要改布局（或改此段绘制方式），后处理无法解决。
2. **C15 残余 4 处穿旗标**：W-AUX-B1-HEATX9→PF938、W-AUX-RCM-NX9→PF911、W-N202→PF909/PF910（RI1 密集区旗标）。
   同一 dogleg 尝试无法在不新增冲突的前提下绕开；需要旗标重摆或布局留空。
3. MWESS 16 条未布线 / 星环分组告警等 Claude 报告中的其它遗留项未动。
4. M01–M12 仍只在审计清单，未接表单实时提示/错误级禁止出图。
5. 基线/`docs/audit-status.md` 尚未 `--update-baseline`（当前 e2e 仍通过：违规计数只降不升）。

## 验证

- `npm run test:e2e` → 4/4 通过（evse 633s；mwess 473s；starring 53s；grouping 44s）。
- 单测 78/78 通过。
- 代价：EVSE 生成 282s → 633s（dogleg 每候选需 audit，已做 geocheck 预筛 + 缩减 L 候选；仍重，后续可优化为局部检查）。

## 2026-12-28 追加：M01–M12 接到输入表单

`index.html`：设计输入区新增 `#inputChecks`（`renderFields()` 末尾调用 `renderInputChecks()`，字段一改即重算）；
检查来自 `EVSE_CORE.build(normalizeParams('evse', ST.params)).inputChecks`。错误级红色、警告级橙色、无则显示通过；
`generate()` 入口遇到 error 级直接 throw（runBusy 显示“生成失败：输入检查未通过，禁止生成：…”），不再出图；
警告级仅提示、可继续生成。此前 M01–M12 只在生成后的审计清单中出现。

## 2026-12-29 追加：电源旗标重摆（`postFixFlagRelocate`）

dogleg 后仍剩 4 处穿旗标。新增 `postFixFlagRelocate(design)`（evse，dogleg 之后、applyISO 之前）：

- 对 bodyCrossings 里的 pwr 旗标：枚举宿主引脚附近网格（dx −140..200、dy −100..120，步 20）与两种 L 形短接线，
  geocheck 预筛（body 降、pin 不增）→ repairVec 验收（硬指标不恶化）才移动旗标并重写其短接线；
- 移动后若 `flagsRelocated>0`，再跑一次 `EVSE_LABELFIX.run(d)`（把 C08 20→21 压回 19）。

结果（EVSE 默认）：bodyCrossings **4→1**（PF938、PF911、PF910 已移位；只剩 W-N202→PF909），C08 20→**19**，
C16 150→155；C15 仍阻断（端子压线 0 处、穿器件本体 1 处）。e2e 4/4，unit 78/78。

仍剩：C05/C14（QS1 pin8 双分支共线 30px，同前）、C15 最后 1 处穿旗标 PF909；
**EVSE 仍 D/BLOCKED**。
