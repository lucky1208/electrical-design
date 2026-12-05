# EVSE_GEO 布线/DRC 引擎深度审计报告

审计员：audit-geo-routing（只读审计，未修改任何引擎文件）
审计窗口：2026-11-15 10:43 – 11:20（Asia/Shanghai）
对象：`schematic/deploy/evse-geo.js`（布局 / 正交布线 / DRC 规则引擎）及关联模块

---

## 0. 版本与方法声明（必读）

审计期间引擎被 lead 实时修改，本报告区分三个版本：

| 版本 | 时间 / 大小 / SHA-256 前缀 | 用途 |
|---|---|---|
| **基线版** | 2026-11-01 22:17，206,671 B，3664 行 | 全文逐行审读 + 实证复跑（10:51–10:54）。`tests/e2e-baseline.json`、10:43/10:45 审计产物对应此版。**未标注的行号均指此版** |
| **11:02 版** | 11:02:32，209,946 B，`B5ABB75F…` | hash-guarded 验证运行（运行期间哈希稳定） |
| **11:10 版** | 11:10:30，210,838 B，`40017C11…` | hash-guarded 验证运行：EVSE 段稳定；**MWESS 段运行中引擎再次被改（11:19:29 → `3AEB4907…`，213,421 B），MWESS 数字为混版结果，归因需谨慎** |

方法：全文逐行阅读；4 个只读分析脚本（`out_audit/_tmp_geo_*.js`）；EVSE×4 / MWESS×3 真实 `generate()` 复跑；违规对级几何取证（坐标/引脚/求解轮次）。证据文件清单见 §11。

---

## 1. generate() 全流程与 strict 声明核实

### 1.1 流程（基线版 3586-3661）

**MWESS**（3589-3614）：`EVSE_MWESS.build`（自带坐标）→ `frameAll` → `route`（**strict=true**）→ LABELFIX → `snapEnds/forceOrtho/crossings` → `separate(4)` → `snapEnds/forceOrtho/separate(8)` → LABELFIX → `audit` → `fixC08` → `fixClear8` → LABELFIX → `snapEnds/forceOrtho/fitRoutedFrames/crossings/fixCrossXrefs/fixC08/repairLabelCross/repairBodyCross/enforceC13/nudgeC14(家族空操作)/crossings/nudgeC14(空操作)/emergencyRoute/enforceC13/detouch/snapEnds/forceOrtho/crossings/audit`（3611 单行串行）。

**EVSE**（3615-3660）：`EVSE_CORE.build` → `place`（硬编码坐标 + 跨页符 LAT 避让摆放 + boxes + 自适应图幅）→ `route`（**strict=false**）→ `separate(8)` → LABELFIX → `snapEnds/forceOrtho/healReroute/forceOrtho` → LABELFIX → `detouch/snapEnds/forceOrtho` → `untangleOwn` → `clearFixXref` → `crossings` → `deSpike` → `separate(3)/snapEnds/forceOrtho` → `crossings` → `fixC05` → `deSpike` → LABELFIX → `fixC08` → `deSpike` → LABELFIX → `fixPinTransit` → `deSpike` → `separate(2)/snapEnds/forceOrtho` → `fixClear8` → `deSpike` → `fixCrossXrefs` → `fixC08` → `repairLabelCross` → `repairBodyCross` → `enforceC13` → `nudgeC14` → `crossings` → `nudgeC14` → `crossings` → `nudgeC05` → `crossings` → `fixXrefOverlap` → `emergencyRoute` → `crossings/audit`。

各步作用：place=坐标即数据；route=逐网求解并登记通道；separate=同向平行段推挤分轨；snapEnds=脱 pin 端点重新求解；forceOrtho=斜段拆 L；healReroute=穿 keepout 线整线重布；detouch=异网端点接触挪离；untangleOwn=K*N→KF 穿自体网络改 Z 径；clearFixXref=穿跨页符/文字框段正交绕行；crossings=统一生成半圆跨越+结点；deSpike=清折返/共线冗余；fixC05/fixC08/fixPinTransit/fixClear8=审计驱动局部修正；fixCrossXrefs/fixXrefOverlap=跨页符位置修正；repairLabelCross/repairBodyCross=穿框段候选绕行；enforceC13=禁布框违规重布；nudgeC14/nudgeC05=共线/间距终局修正；emergencyRoute=失败网应急求解；LABELFIX=文字带避让（动文字不动线）。

### 1.2 "strict 路由失败不兜底穿器件"——**仅对 MWESS 属实**

- strict 开关 = `family==='mwess'`（route:534,590；snapEnds:2229；reroute:1603；healReroute:2266）。
- MWESS 路径：`solve` strict 走 FANOUT 6 档（639,655-660）→ `solveAt` 形状轮（741-747）→ A* 避文字（751-752）→ A* 允许压文字（754-755）→ 硬障-only A*（**strict 仍带 used**，774-778）→ 全失败返回 null（780）→ `n.err='ROUTE_NO_CLEAR_PATH'`（591）。`emergencyRoute` strict 只走 modes=[1]（3482），验收查 c02/c11/c12/c13（3497-3500），无 legacy 视觉兜底（3510 的 `!strict` 条件）。
- **实证**：MWESS via 直方图无任何 FALLBACK/shape-hard/nogap 线（824 shape + 51 shape-fan + 139 astar + 12 REPAIR-BODY + 59 EMERGENCY-ROUTE）。历史 P0"最少冲突兜底"在 MWESS 确已消除。
- **EVSE 仍走完整非严格兜底链**（758-821）：`shape-nogap`（忽略 used，762）、`shape-hard`（忽略文字+used，768）、`astar-hard`（used=null，774-777）、`FALLBACK-ORTH-BK/-HB`（首末段不查 used）、**`FALLBACK-ORTH-MIN`（813-821，无任何 ok() 复核的最少冲突盲选）**，以及 `EMERGENCY-CHANNEL`（3510-3533，仅 `wireHardClean` 器件净空，注释自认可静默交叉/重叠）。
- **实证**：EVSE 基线 14 条线来自这些轮次（shape-hard×5、shape-nogap×7、astar-hard×1、FALLBACK-ORTH-MIN×1）；W-N169（shape-hard）直接造成 14 处 C03，W-N191（shape-hard）造成 C05。
- **潜在漏洞**：`rerouteWireHard`（3409-3438，enforceC13/nudgeC14/nudgeC05 调用）基线版对 MWESS 也传 strict=false（3430-3431），验收只查该线 c13/c12（3435）。（11:02 版已加 strictMode 参数并先严格后放宽——见 §9。）

### 1.3 n.err 与 wire 互斥

- 初始 route：失败置 err 且不建线（591）——互斥成立。实证两场景最终设计 `withErrAndWire=0`、`noErrNoWire=0`、MWESS `errNoWire=37`。
- **修复路径破坏互斥**：`reroute()` 失败置 err 但旧线保留（1604-1605）；`snapEnds` 同（2230）；`dragJunction` 移器件后 reroute 失败无回滚（2181）。此时 net 同时有 err+wire，而 **B02 的 b02ok 不检查 routeFailed**（1779，`otherNetErrors` 明确排除 ROUTE_NO_CLEAR_PATH）→ 静默通过 B02（F08）。当前基线未触发。

---

## 2. solveAt()/A* 实现评估

- **障碍模型**：硬障 = `deviceKeepout`（本体+全部引脚尖端外扩 2，104-118）；A* 光栅再扩 PAD=8（917）→ 实际禁布 body+10。软障 = label/xref boxes（route:543-546），A* 罚 2600 不禁止（969）；已占通道罚 1400 不禁止（970,943）。端点器件不入 A* 硬障（893），由 ok() 复核。管脚延伸区通过 deviceKeepout 的引脚尖端包络体现；C12/C13 审计同口径。
- **平行间距**：`tooClose`（505-523）8px 桶查同向段，重叠容差 2px；`commonPinEscapeOnly`（487-504）仅豁免"恰共享 1 引脚 + 双方均引出段 + 重叠≤22px"。A* gapOf 不带 owner（943）→ 比 ok() 更严，无豁免漏洞。
- **端点首末段通道检查（历史 P0）**：ok() 703 行 `strict || (i>0 && i<len-1)` —— **仅 strict 全段检查**。EVSE 非严格首末段仍跳过；**单段线（i=0 即首即末）完全不做通道检查**。实证：W-N002、W-N192 均单段线（via=shape），与邻线共线重叠 30/36px → C14。**历史 P0 只修了 MWESS 一半**（F01）。
- **ok() 完全不检查垂直端点/角点接触**（679-716 只有硬障/软障/平行 used）→ 路由器"合法"产出 C03 端点接触（F02）。
- **自体器件豁免过宽**：ok() 对端点器件首末段只查 core（684-689），不要求沿引脚轴向外引 → 引出段可沿引脚列横穿同器件其他引脚（W-N169 沿 A1 西引脚列 x=612 下行 693px，穿 14 个他网引脚电点）。C12 审计同样豁免（1986）；fixPinTransit 跳过端点器件全部引脚（2614）且不动首末段（2634）→ 修不了（F03）。
- **stubFix 后验证缺口**：route 在 ok() 通过后插入 10px 引出段（593-626）并取整（626），插入段不再复核障碍/通道 → 可后置引入违规；取整理论上可把 8px 缩到 7（F01 附属）。
- **A* 完备性**：格网坐标来自障碍边界 LANES=[8,16,24]（889）；`axisCoords` 超 cap 均匀降采**可能丢唯一可行车道**（850-866，注释自认曾是 68 条失败真因）；MAXPOP 60k/120k/220k（886）耗尽即失败；长跨度 cap 220 仍可能栅距>8。B02 部分失败属算法不完备而非纯布局无通道（F13）。
- **失败后是否输出违规线**：strict 不输出（实证）；非严格经兜底链会输出（实证 14 条）。

---

## 3. 结构化发现清单（F01–F18）

> 行号为基线版（11-01）。严重度：P0=阻断性正确性；P1=显著质量/审计失真；P2=次要/卫生。"状态"列标注 11:10 版是否已处理。

### F01【P0】EVSE 非严格兜底链仍产出违规线 — 状态：未修
- 位置：route:534,590；solveAt:758-821（尤其 813-821 FALLBACK-ORTH-MIN）；emergencyRoute:3510-3533；ok():703；stubFix:593-626。
- 根因：strict 契约只绑 mwess；FALLBACK-ORTH-MIN 无 ok() 复核；EMERGENCY-CHANNEL 只查器件净空；非严格 ok() 首末段/单段线不查 used；stubFix 后验证。
- 实证：14 条兜底线；W-N169→14 处 C03；W-N191/W-N002/W-N192→C05/C14。11:10 版兜底使用反而上升（FALLBACK-ORTH-MIN 1→3，另 FALLBACK/FALLBACK-ORTH-H/FALLBACK-ORTH 各 1）。
- 最小修复：① ok() used 全段检查扩展到非严格（保留 ignoreUsed 轮作最后连通手段）；② FALLBACK-ORTH-MIN 前加硬障复核；③ legacy channel 接受前加 wireInterferenceClean(parallelOnly)；④ stubFix 插入段做 hitRect/tooClose 复核。风险：中——EVSE 兜底使用率上升，需重跑基线确认 unrouted 不增。

### F02【P0】C03 端点接触：测量/生成口径差 + detouch 方向缺口 — 状态：部分（伪影已消，真实角点未修）
- 位置：ok():679-716（无垂直端点检查）；crossings 规则1:1390（1.5px 端部死区）、catch-all:1507-1513（仅 interior）；auditCrossings:387-404（计所有对）；detouch:1196（仅竖线端点落横线）、1195/1197（moved<4×3 pass）、1249-1251（角点分支只查 ptsIntrude）。
- 根因：审计计端点接触，生成只补 interior hop；detouch 只覆盖一个方向且容量≤12；角点分支无线间检查。
- 实证：基线 EVSE 19/19、MWESS 60/60 全为非 interior。MWESS 60 中 58 为水平共线断点伪影（11:02 版合并后 60→2 揭示），2 为真实角点；EVSE 19=18 引脚穿越+1 角点。11:10 版残留 EVSE 2（W-N037/W-N040@356,322/274,322）、MWESS 3（全 realBend）。
- 最小修复：detouch 补水平方向 + 容量提升 + 角点分支加 wireInterferenceClean + 管线末尾收敛（**代码级方案见 §10**）。预防性：ok() 增加垂直端点接触拒绝（中风险：B02 可能上升）。

### F03【P0】线沿自身端点器件引脚列穿其他引脚电点 — 状态：渲染层已修（hop），几何根因未修
- 位置：ok():684-689；audit C12:1986；fixPinTransit:2614,2634；crossings V12b:1494（基线按器件豁免）。
- 根因：自体 stub 豁免不要求轴向朝外；V12b 按器件豁免；fixPinTransit 盲区。
- 实证：W-N169（COMM-A5-A1-H，shape-hard）`[1492,1796]→[612,1796]→[612,1103]` 穿 A1 西引脚列 14 引脚；同型 A5/T2/RI1 共 18 处。
- 最小修复：ok()/C12 自体 stub 豁免改 leadStubSegW 式"轴向+朝外"；fixPinTransit 豁免精确到本网络两引脚、允许对 stub 段重布。风险：中。lead 已做"精确到引脚补 hop"的诚实渲染版（C03 消除），但线仍贴引脚电点，C12 仍豁免。

### F04【P0】C14 修复器 oracle 比审计宽 — 状态：已修（11:02）
- 位置：c14Conflicts:3258（共享引脚一律豁免）vs audit C14:2026-2027（仅 commonPinEscapeOnly）。
- 实证：W-N035（via=C14-NUDGE）被移到 W-N002 上重叠 30px，宽 oracle 看不见。
- 修复：统一口径（lead 已做，现 3269-3272）。低风险。

### F05【P0】修复器互相制造违规且死锁 — 状态：已修（11:02，repairVec/vecLe）
- 位置：nudgeC14:3293,3329（无 C05 守卫）；nudgeC05:3362,3396（要求全局 C14=0）；rerouteWireHard:3435（仅 c13/c12）。
- 实证：W-N152/W-N155 gap=1 ol=1360（C14-NUDGE+C13-REROUTE 制造）；W-N170 与 N194/N234/N256 gap=4 三对。
- 修复：统一 Pareto 向量 + 先严格重布（lead 已做）。残留问题见 F11。

### F06【P1】C07 根因：fixCrossXrefs 过松 + fixXrefOverlap 过紧 — 状态：未修（11:10 版 C07 反弹到 3）
- 位置：fixCrossXrefs:2976（仅 bodyViolationCount↓）；fixXrefOverlap:3576（要求 blocking.length===0）。
- 实证（基线 C07=1）：XR001A 被 fixCrossXrefs 移到 (1159,1623)=候选 RI1:A+(40,0) 精确命中，压 PJ2 本体；fixXrefOverlap 因 C03/C05/C14 永在而永不可达。11:10 版 C07=3：SR1(body)×XR016B、SR1(body)×SR1(label)、XR014B×XR016B——同型根因（xref 移动无 C07 守卫）。
- 最小修复：fixCrossXrefs/fixC08-xref 分支接受条件并入 repairVec（c07 不增）；fixXrefOverlap 改"c07 严格下降且 vecLe"。低风险。

### F07【P1】wireInterferenceClean 阈值/家族口径不一致 — 状态：未修
- 位置：wireInterferenceClean:3158（overlap>3）vs C14:2025（>0.01）；repairLabelCross:3024 / repairBodyCross:3097（mwess-only）。
- 实证：RS485A 三胞胎 REPAIR-BODY 造 H@1632 ol=1×2、V@1145 ol=21；EVSE W-N181/186/187（REPAIR-BODY/LABEL）gap=6/2。
- 最小修复：阈值对齐 0.01；去掉 family 条件。低风险（可能略增修复拒绝率，Pareto 向量平衡）。

### F08【P1】B02 审计漏洞：err+wire 静默通过 — 状态：未修
- 位置：audit B02:1776-1779；reroute:1604；snapEnds:2230；dragJunction:2181。
- 最小修复：b02ok 增加 `routeFailed.length===0`；或失败时删旧线。低风险。

### F09【P1】C05/C14 同名豁免政策不一致 — 状态：未修（决策项）
- 位置：C05 E1:1933 vs C14:2014-2034。
- 实证：EVSE 基线 C14 8 对中 5 对同名（RS485A/1×3、CANH1/1、INCANL/1，均共享 XR 引脚）；11:10 版 C14=3 中 2 对仍为同名 CANH1（N184/185、N186/187 H@1198）。
- 最小修复：二选一——C14 增加同名豁免（与 C05 一致，但掩盖真实共线）；或同名汇接合并为干线+结点渲染（正解，改网表/渲染，中风险）。

### F10【P1】布尔守卫 failOf 允许已失败规则无限恶化 — 状态：部分（nudge 系已改 repairVec；fixC05/fixC08/fixPinTransit 仍旧）
- 位置：fixC05:2426,2457；fixC08:2505,2545；fixPinTransit:2591,2659。
- 最小修复：改计数向量（fixClear8 cntOf 模式）。低风险。

### F11【P1】repairVec 向量不完备 + 性能 + 副作用 — 状态：部分（11:10 已补 crossings 前置与 c10；仍缺 c08）
- 位置：基线 fixClear8:2802,2841；11:10 版 repairVec:3429-3450、vecLe:3451-3454。
- 问题：① 缺 c08（EVSE C08 13→19→50 无人守卫）；② 每候选 crossings+audit+auditCrossings+c02/c11/c12/c13/c14 全量扫描，EVSE 70s→185s、MWESS 100s→200s；③ repairVec 内 crossings() 会 V9-MERGE 改动 w.pts（测量带副作用），拒绝路径恢复 pts 后 hops 暂陈旧（最终管线 crossings 兜底，输出正确性不受影响）；④ c01/c04 未入向量（c01 由 nudge 预检+solve 正交保证、c04 由 crossings 同步再生，可接受但应注释说明）。
- 最小修复：补 c08；audit 内部暴露 `design._c03missing/_txtHit` 供 repairVec 复用（免三重 crossingPairs 扫描）；候选先几何预筛再 repairVec（fixClear8 模式）；器件 keepout 表按 sheet 缓存。低风险。

### F12【P1】emergencyRoute 登记/验收缺口 — 状态：部分（11:10 parallelOnly 门；legacy 仍不登记 used）
- 位置：emergencyRoute:3530（legacy 接受后不 addWireUsed）；3497-3500（strict 验收无 C03）。
- 最小修复：legacy 接受后补 addWireUsed；端点接触交给补全后的 detouch（§10）。低风险。

### F13【P1】A* 不完备（降采丢车道/预算）— 状态：未修
- 位置：axisCoords:850-866；pathFind:886,889。
- 最小修复：短跨度网 cap 提升；must 坐标邻域保护；失败网 rip-up（阶段2）。中风险（运行时）。

### F14【P2】C06 末段终点漏查 — 未修
- 位置：audit:1886（只查段起点）。修复：补末点。极低风险。

### F15【P2】存在性检查冒充验证 — 未修
- 位置：B04:1787-1790（只数对数，detail 声称验证标注内容）；G04:2098-2105 + evse-core:101（coilDiode=!!opt.coil 构造期声明）；A10:1752（EVSE 仅查 SB1/SQ1 存在，串联链验证在 calc 侧未被 geo 引用）。
- 修复：文案降级"未验证"或补真实测量。低风险。

### F16【P2】死代码/诊断状态 — 未修
- VIA:16,717-718（直连捷径不更新→陈旧诊断）；OWN_HARD:650-652（只写不读）；fixBusThrough:1263 / xrefNudge:2468 / extendPins:2373（从未调用）；rerouteWireHard/nudge 覆盖 via 丢失求解轮次溯源。
- 修复：清理；via 保留原轮次+修复标记。低风险。

### F17【P2】交互路径 DRC 不完备 — 未修
- dragSegmentCore:1638-1651（单步固定 8px 挤推，不查被推线与第三线）；dragSegment:1663-1681（回滚只查正交+器件 keepout，不查 C05/C14/C03）；dragJunction:2181（失败无回滚→err+wire）；reroute:1590（跳过 manual 线→违规固化）。
- 修复：回滚判据并入 repairVec；manual 线可选重解。中风险（交互行为变化）。

### F18【P2】无守卫的几何步骤 — 未修
- separate:1010-1141（items lo/hi 缓存陈旧，同轮漏判；无审计向量）；untangleOwn:2399（无条件重写 pts）；forceOrtho:2273（拆斜段不查障碍）。
- 修复：纳入统一 Pareto 或至少 ptsIntrude+wireInterferenceClean。低风险。

---

## 4. 四类违规的具体根因与最小修复（实证）

### 4.1 C03（基线 EVSE=19 / MWESS=60）

**跨越在哪一步加**：`crossings()`（1359-1522），管线多次调用，最终 audit 前一次是新鲜的（EVSE:3658 / MWESS:3611）——"后处理移线后未重算跨越"**不是**基线残留原因。

**真正的不一致**：auditCrossings（387-404）对所有异网垂直交叉对（含端点接触，tol 0.5）要求 hop；crossings 规则1 留 1.5px 端部死区（1390）、catch-all 只补 interior（1508）→ 非 interior 端点接触永远无 hop；ok() 不拒绝端点接触 → 持续产出；detouch 方向缺口+容量上限修不完。

**实证分解**：
- EVSE 19 = **18 引脚电点穿越 + 1 角点**。14 处同根源：W-N169（shape-hard）末段沿 A1 西引脚列 x=612 下行穿 14 个他网引脚终结点（y=1122…1350，间距 19）；其余 4 处同型（A5@1492,1778 / T2@512,474 / RI1@1119,1674/1688）。
- MWESS 60 = **58 共线断点伪影 + 2 真实角点**（11:02 版水平共线合并后 60→2 揭示；残留 W-N165/W-N190@1771,2650、W-N168/W-N190@1785,2950 与基线清单吻合）。机制：水平线被 repair/separate 拆成共线多段（MWESS 管线不调 deSpike），交叉恰落拆分点 → 审计按段测为端点接触、规则1 按端部死区跳过 → 无 hop。属测量/生成口径伪影，非真实短路。

**最小修复**：①（lead 已做）水平共线合并 + V12b 精确到引脚 → 60→2、19→2；② 残留真实角点：detouch 补水平方向（§10 代码级方案），预计清零；③ 几何根因 F03（自体 stub 轴向豁免）防复发。

### 4.2 C05（基线 EVSE=10）

10 对归因（明细见 `_tmp_geo_evse_analysis.json`）：
- 非严格兜底直接制造：W-N191（shape-hard）/W-N194 gap=2；W-N002/W-N035 gap=0（单段线不查 used）。
- 修复器制造：W-N152/W-N155 两对（gap=1 ol=1360、gap=2 ol=257；C13-REROUTE 无 C05 守卫 + C14-NUDGE 无 C05 守卫）；W-N170（C13-REROUTE）/N194/N234/N256 三对 gap=4；W-N181/186/187（REPAIR-BODY/LABEL，EVSE 无线间检查）gap=6/2。
- 贪心局部极小：各步只接受净对数下降，允许拆东墙补西墙。

**最小修复**：① 统一 Pareto（lead 已做，补 c08/性能见 F11）；② EVSE repair 去 mwess-only 条件（一行，低风险）；③ ok() 非严格全段查 used；④ 残留对成对协同移动/双网 rip-up（单步 Pareto 已证明不够——11:10 版残留 3 对仍卡在 N037/N040 同走廊）。

### 4.3 C14（基线 EVSE=8）

8 对全部 sharePin=True，5 对同名：
- 政策不一致（F09）：C05 E1 豁免同名、C14 不豁免 → RS485A/1 三胞胎（H@1632 ol=1×2、V@1145 ol=21）、CANH1/1（H@1198 ol=238）、INCANL/1（V@260 ol=36）被计错。
- 1px 重叠：REPAIR-BODY 经 wireInterferenceClean overlap>3 放行（F07）。
- 长重叠：nudgeC14 宽 oracle（F04，W-N035→W-N002 ol=30）+ 非严格单段线不查 used。
- 异名 3 对（N002/N035、N170/N275、N263/N269）为真实间距违规，机制同 C05。

**最小修复**：① c14Conflicts 同口径（已修）；② wireInterferenceClean 阈值 0.01；③ 同名政策决策（建议合并干线+结点，而非简单豁免）；④ nudge 向量含 C05（已修）。

### 4.4 B02（基线 MWESS=37）

失败清单全 37 条见 `_tmp_geo_mwess_analysis.json` b02.names。分布：页 {1:5,2:9,3:8,4:4,5:4,6:3,7:4}；类 {AC:4,PE:6,COMM:7,DC:8,CTL:11,SAF:1}。**UPGRADE_PLAN 集中区断言全部核实**：
- A6-L2 ✓（N072 WBA2:A6.L2→A6:L2）；
- DC/DC 尾排 PE/CAN ✓（D10/D20/D21/D22 PE + D21/D22 CANH/L→WBCANM2，7 条）；
- 矩阵页 KC→DCU 线圈回线 ✓（KC24/KC25→DCU2、KB13→DCU1）；
- 枪页粘连检测短接线 ✓（KF1/KF2→KGP/KGN 4 条）；
- 另有 QS1/QS2→WQA L1 分配、WB1→RI1 IMD 抽头、PE1 抽头（A5/CCU2）、BMU 尾排采样（B14/B24→M14/M24）、TA1/TA2→XR 支路电流×4、BCU/CMS/PMU2 CAN 母线抽头、T1:N→T2:N、DCU2:EN_SAFE→XR。

**评估：布局通道容量不足 × 算法不完备叠加，不是 strict 的 bug**。几乎全是密集尾排/母线列短跳线与抽头：8px 净空+keepout 把 22px 引脚间距的可用车道压到 1-2 条；贪心串行先到先占；A* 降采/预算（F13）与固定轴向逃逸降低成功率；无 rip-up/协商拥塞。

**低风险改进（按性价比）**：
1. 布局数据加宽：WBCANM2/WBMU/WBCMS 抽头 gap、D 尾排间距、KC 矩阵行距（纯坐标，零算法风险）→ 直接缓解 7+4+3 条。
2. 跨页符位置：TA1/TA2→XR、DCU2→XR 共 5 条失败在 xref 馈线；fixCrossXrefs 触发从"C02 穿越"扩展到"未布线网"，接受=该网布通+Pareto 不增（复用现有候选机构，低风险）。
3. 末端逃逸：FANOUT 只变长度（639）→ 加横向错车档位；emergencyRoute 反向求解（lead 已加）证明逃逸不对称真实存在。中风险。
4. 短跨度网 A* cap 提升（span<400 时 box0 即 cap 80）。低风险，运行时略增。
5. 阶段2 rip-up+协商拥塞为根本解。

---

## 5. audit() 规则实现质量

| 规则 | 真实测量 | 备注 |
|---|---|---|
| B01 | ✅ 引脚级 conn 计数 | warn 级（悬空不阻断，1770） |
| B02 | ⚠️ | err+wire 漏洞（F08）；e2e 用 n.err 计数当前与审计一致 |
| B03 | ✅ 共享引脚>2 | warn；WB/XR 前缀豁免合理 |
| B04 | ⚠️ 只数 xpair 对数 | detail 声称验证标注内容，实际未验（F15） |
| B05/B06/B07 | ✅ | 显式 ercType、来源绑定、域跨接；unknown 不给 pass |
| C01 | ✅ 逐段正交 | |
| C02 | ✅ core 精确相交 | error（历史 warn 已修） |
| C03 | ✅（历史无条件通过已修） | 生成侧不覆盖端点接触（F02） |
| C04 | ✅ 含 T 分支/端点组 | |
| C05 | ✅ 全对 | 豁免已收窄：同名 E1+共享引脚短引出 E2；与 C14 政策不一致（F09） |
| C06 | ⚠️ 末段终点漏查 | warn（F14） |
| C07 | ✅ boxes 全对 | error |
| C08 | ✅ 段×label/xref | warn（压字不阻断） |
| C09 | ✅ 符号内文字带全对 | |
| C10 | ✅ 活引脚实时校验 tol 1.2 | 不用布线快照 |
| C11 | ✅ 精确线段-矩形相交 | error；lead-stub 豁免与路由同口径 |
| C12/C13 | ✅ keepout/dashedBand 精确 | error（历史 warn 已修）；自体 stub 豁免过宽（F03） |
| C14 | ✅ 共线全对 | 仅 commonPinEscapeOnly 豁免；无同名豁免（F09） |
| G01-G11 | ⚠️ 存在性 | G04 coilDiode 构造期声明；"最优范式"为知识库文案非验证；A10(EVSE) 仅查存在 |
| D03/E01-E05/F01/F02/F04 | ✅ 诚实 unknown/info | ok=null 不计分 |

**blocking**：仅 `!ok && level==='error'`（2148）→ C08/B01/B03/B07/C06/D01 warn 不阻断。
**grade**：≥95/88/78/65→S/A/B/C 否则 D；C02/C05 失败或 C 类得分<12→封顶 B（2140-2144）；warn 失败或权重不全→S 降 A（2145-2147）；**任一 error→强制 D+BLOCKED**（2149）。
**评分**：仅 level≠info 计分（2128），N/A 类别权重归零（2132）——"只计可验证项"属实。

---

## 6. 确定性结论

**README"同参数逐字节一致"对 generate() 输出成立（实证）。**

- EVSE 同参数×3（同进程两次+独立新进程一次）：`JSON.stringify(design)` SHA-256 三次完全一致：`67b832bcb7784e435ad4295dcc5587a7d688a6afaa95f4f600ac527643c25b09`（646,365 B）。
- 随机源：全部加载模块无 `Math.random`；`Date.now` 仅 fixClear8 T8 调试计时（2793-2842，只影响日志）与 e2e 计时/快照元数据（不进 design）；`new Date` 仅 calc/bom/source generatedAt（不在 generate 返回对象）。
- 模块级状态：`VIA`（16）仅诊断字段，顺序执行确定（直连捷径不更新→陈旧但跨运行一致）；`OWN_HARD`（650）只写不读；`T8/SEPDBG/FIXDBG` 仅日志开关；`RAILS`（evse-core:17）每次 build 重置；符号注册表 S build 后无突变（extendPins 死代码）。Heap tie-break、Object.keys 插入序、排序 tie-break（556 `|| p.i-q.i`）均确定。
- 边界：generate 全同步，单进程不可交错；Worker 独立模块实例。风险在未来并发/增量重布（阶段2 清理 VIA/OWN_HARD/T8 仍应做）。BOM/校核证据包含时间戳，导出包非逐字节稳定（与 generate 无关）。
- 注意：lead 实时修改引擎期间，"同参数"跨版本不可比；本结论限同版本。

---

## 7. 后处理不变量覆盖（UPGRADE_PLAN 阶段2"任一违规增加即回滚"）

| 步骤 | 回滚 | 守卫向量 | 缺口 |
|---|---|---|---|
| separate | 逐候选 ✅ | 正交+body+keepout | 无审计向量；可增 C03/C08；缓存陈旧 |
| detouch | 逐候选 ✅ | ptsIntrude（pin 分支+wireInterferenceClean） | 角点分支无线间检查；方向缺口；容量≤12 |
| snapEnds/healReroute | ❌ | solve 成功即接受 | 失败留 err+wire；EVSE 非严格兜底 |
| forceOrtho/untangleOwn/deSpike | ❌ | 无/几何清理 | untangleOwn 无条件重写 |
| fixC05 | 逐候选 ✅ | C05↓+C02/C10/C01/C11 布尔 | 无 C03/C07/C08/C14；允许交换 |
| fixC08 | 逐候选 ✅ | C08↓+C07/C10/C11 布尔（线分支+C02=0） | 无 C03/C05/C14；xref 分支因 C10 几乎不可接受 |
| fixPinTransit | 逐候选 ✅ | transit↓+7 项布尔 | 无 C03/C14；自体引脚/首末段盲区 |
| fixClear8 | 批量 undo+banned ✅ | 计数 Pareto（框/线/净空）+okP 7 项 | 无 C03/C04/C14；允许净计数交换 |
| fixCrossXrefs | 全量快照 ✅ | 仅 bodyViolationCount↓ | 无 C07/C08（C07 根因） |
| repairLabel/BodyCross | 逐候选 ✅ | body+box（mwess 加 wireInterferenceClean） | EVSE 无线间检查；阈值>3 |
| enforceC13/rerouteWireHard | 单线 ✅ | 仅该线 c13/c12（基线） | 无 C02/C05/C14/C03；基线 MWESS 用非严格 solve |
| nudgeC14/nudgeC05（基线） | 逐候选 ✅ | 宽 c14Conflicts/全局 C14=0 | F04/F05 |
| nudgeC14/nudgeC05（11:10） | 逐候选 ✅ | repairVec 9 维 Pareto | 缺 c08；性能；测量副作用（F11） |
| fixXrefOverlap | 全量快照 ✅ | blocking.length===0 | 永不可达（C07 卡死） |
| emergencyRoute | pop ✅ | c02/c11/c12/c13（+11:10 parallelOnly 门） | 端点接触委托 detouch（F02 未补则 C03 上升）；legacy 不登记 used |

**结论**：基线版无任何一步实现完整违规向量守卫；11:10 版 nudge 系的 repairVec 是首个统一向量（9 维），仍缺 c08，且 xref 移动类步骤（fixCrossXrefs/fixC08-xref/fixXrefOverlap）未接入 → C07/C08 在迭代中反弹（§9 数据）。

---

## 8. reroute/dragSegment 交互路径（简查）

- `dragSegment`（1657-1688）：事务快照+回滚 ✅，但回滚判据只有正交+器件 keepout（1663-1681），不查线间 C05/C14/C03；`dragSegmentCore` 挤推单步固定 MIN_CLEAR（1647），被推线与第三线冲突不检查不级联；被推线标 manual（1651）→ reroute 跳过（1590）→ 违规固化。
- `dragJunction`（2159-2203）：引脚重合点移器件+reroute，失败无回滚→err+wire（F08 触发器）；自由结点平移只跑 crossings 无 DRC。
- `reroute`（1569-1611）：used 登记排除 dirty/目标线 ✅，按引脚序 ✅；失败置 err 留旧线 ❌；不刷新 design.soft（LABELFIX 后 boxes 已变，soft 是 route 期快照）→ 文字障碍陈旧。

---

## 9. 对 lead 已做修改的评估（三轮）

### 9.1 第一轮（10:57–11:02，B5ABB75F）——方向正确，效果实证

已落实：① crossings 水平共线合并（消 MWESS 58 处伪影 C03）；② V12b 豁免精确到引脚（消 EVSE 18 处引脚穿越 C03，诚实渲染）；③ c14Conflicts 与审计同口径（F04 ✅）；④ nudgeC14/nudgeC05 统一 repairVec Pareto+先严格重布（F05 死锁解除 ✅）；⑤ emergencyRoute 6 档 esc+反向求解+wireInterferenceClean 全门。

验证（hash-guarded，稳定）：EVSE C03 19→2、C05 10→4、C14 8→1、C07 1→0、C08 13→19(warn)，耗时 70→180s；MWESS C03 60→2、C08 18→11，**B02 37→41（+4 回归）**。

回归机制：emergencyRoute 全门 `!wireInterferenceClean(design,w)` 把带角点接触的应急路径拒成未布线（EMERGENCY-ROUTE 59→55、REPAIR-BODY 12→0）。已即时通报 lead。

### 9.2 第二轮调整①：emergencyRoute 干扰门放宽 parallelOnly（11:10，40017C11，现 3556 行 `wireInterferenceClean(design, w, null, true)`）

**评估：部分解决——回归机制缓解，但委托链不完整，需与 F02 修复捆绑。**

- ✅ 机制正确：parallelOnly（3176）只查平行重叠（C05/C14 类），不再因角点接触误拒应急路径。实证 EMERGENCY-ROUTE 55→73（多救 18 条），MWESS unrouted 41→38。
- ⚠️ **B02 仍 38>37**（且该 MWESS 运行混版——运行中引擎 11:19:29 又被改，数字仅供参考；需在稳定版复跑确认）。parallelOnly 不是 B02 回归的唯一因素：REPAIR-BODY 12→0→1 表明 repairBodyCross 行为也变了。
- ⚠️ **委托链缺口（关键）**：注释说"端点接触交给 crossings 引脚跨越+detouch"，但——crossings 只对**引脚电点穿越**（V12b）与 **interior 交叉**补 hop；**非引脚的线-线角点接触既无 hop 也无人修**（detouch 方向缺口 F02 未补）。实证：MWESS C03 2→3（新增 realBend @1550,4339 / @1056,1378×2，即应急接受后无人处理的角点）；EVSE 残留 2 处同型。**parallelOnly 门必须与 §10 的 detouch 扩展同批落地，否则 C03 会随应急布线量上升。**
- ⚠️ parallel 分支阈值仍 `overlapLen<=3`（3169）：应急路径仍可造 ≤3px 共线重叠而 C14 计 >0.01（F07 未修）。建议同批对齐 0.01。
- ✅ repairLabelCross/repairBodyCross 调用未传第 4 参 → 仍全模式，正确。

### 9.3 第二轮调整②：repairVec 先 crossings() 再 audit() + 加入 c10（现 3429-3454）

**评估：指出的两个问题已解决 ✅，但暴露/遗留三个新问题。**

- ✅ stale-hops 解决：c03 现在用当前几何的新鲜 hops 测量（3430 crossings 前置）。
- ✅ c10 入向量（3432-3438 计数、3444/3452 纳入 vecLe），lateral/重布不再能悄悄脱 pin。
- ⚠️ **仍缺 c08**：EVSE C08 13→19→**50**（11:10 版）持续上升无人守卫。建议 repairVec 增加 c08（复用 audit 内部 txtHit 计数，见下性能建议），或在全部走线移动结束后再跑一次 LABELFIX（动文字不动线，零几何风险）。
- ⚠️ **性能恶化**：每候选 = crossings（2×crossingPairs+规则 O(S²)）+ audit（含又一次 crossingPairs+全量 DRC）+ auditCrossings（再一次 crossingPairs）+ c02/c11/c12/c13/c14 各 O(W×D×S)。EVSE 185s（基线 70s）、MWESS ~200s（基线 100s）。建议：audit 内部把 `crossingAudit.missingHops.length` 与 txtHit 暴露到 `design._c03missing/_c08hits`，repairVec 直接复用（省两遍全量交叉扫描）；候选先做 fixClear8 式几何预筛再 repairVec；keepout 表按 sheet 缓存。
- ⚠️ **测量副作用**：repairVec 内 crossings() 的 V9-MERGE 会改 w.pts（共线点合并）。拒绝路径恢复 pts 后 hops 暂陈旧（下一次 repairVec/管线末尾 crossings 会刷新，最终输出正确）；但 EVSE 兜底使用上升（FALLBACK-ORTH-MIN 1→3、新增 FALLBACK/FALLBACK-ORTH-H/FALLBACK-ORTH 各 1）提示修复流对几何的扰动变大。建议：把 V9-MERGE 从 crossings 拆为独立 normalize 步骤，repairVec 只测不改（或测量用 pts 副本）。
- ℹ️ c01/c04 未入向量可接受：c01 由 nudge 正交预检+solve 正交保证；c04 由 repairVec 内 crossings 同步再生。建议注释说明。
- ⚠️ **C07 反弹（11:10 版 EVSE C07=3：SR1×XR016B、SR1×自身 label、XR014B×XR016B）**：repairVec 有 c07 维度，但 **xref 移动类步骤（fixCrossXrefs/fixC08-xref 分支）未接入 repairVec**（F06 未修）——它们仍按旧 oracle 接受。C07 的反复证明：统一向量必须覆盖**所有**移动器件/走线的步骤，否则未守卫步骤会把已修维度打回去。

### 9.4 三轮迭代违规轨迹（同场景）

| 指标 | 基线(11-01) | 11:02 版 | 11:10 版 | 备注 |
|---|---|---|---|---|
| EVSE C03 | 19 | 2 | 2 | 残留 N037/N040 角点（F02） |
| EVSE C05 | 10 | 4 | 3 | 贪心局部极小 |
| EVSE C14 | 8 | 1 | 3 | 含 2 对同名 CANH1（F09） |
| EVSE C07 | 1 | 0 | **3** | xref 移动无守卫（F06） |
| EVSE C08(warn) | 13 | 19 | **50** | 缺 c08 守卫（F11） |
| EVSE 耗时 | ~70s | 180s | 185s | repairVec 全量扫描 |
| MWESS B02 | 37 | **41** | 38* | *混版运行，需稳定复跑 |
| MWESS C03 | 60 | 2 | 3* | parallelOnly 委托链缺口 |
| MWESS C08(warn) | 18 | 11 | 20* | |

**总体判断**：方向正确（统一 oracle+Pareto 是 UPGRADE_PLAN 阶段2 的正解），目标维度显著下降；但"任一维度不得上升"尚未闭环——未接入向量的步骤（fixCrossXrefs/fixC08-xref/LABELFIX 时序）与缺失维度（c08）正在反弹。建议下一步优先级：§10 detouch 扩展（清 C03）→ fixCrossXrefs/fixXrefOverlap 接入 repairVec（清 C07）→ repairVec 补 c08+性能（清 C08 上升）→ F07 阈值/家族对齐 → F09 同名政策决策。

---

## 10. F02 最小修复：detouch 水平角点方向（代码级建议，未应用）

### 10.1 缺陷复述

现 detouch（11:10 版 1192-1263，与基线相同）只处理"**竖线**端点/角点落在**横线**内部"（1198 `if (!A.s.v) continue`）。残留 C03 全部是镜像情形"**横线**角点落在**竖线**内部"（EVSE W-N037/W-N040@356,322/274,322；MWESS W-N202/W-N218@1550,4339 等，分类器确认 realBend、interiorV=true、interiorH=false）。另：容量 moved<4×3 pass≤12；角点分支（1251）只查 ptsIntrude 不查线间；未跳过 sharesEndpointPin 的同节点对（审计 sameNode 不计违规，detouch 却会尝试挪动）。

### 10.2 建议改动（4 处，均为局部、逐候选验证、可回滚）

**改动 A：新增水平方向 pass（镜像现有逻辑，可作 detouchH 独立函数或并入 detouch 第二循环）**

```js
/* F02: 横线角点/端点落在竖线内部 → 沿水平挪离（镜像现有竖直方向） */
function detouchH(design) {
  for (let pass = 0; pass < 6; pass++) {
    const segs = [];
    design.wires.forEach(function (w) { segsOf(w.pts).forEach(function (s, i) { segs.push({ w: w, i: i, s: s }); }); });
    let moved = 0;
    for (let i = 0; i < segs.length && moved < 16; i++) {
      const A = segs[i]; if (A.s.v) continue;                 /* A 须水平 */
      for (let e = 0; e < 2; e++) {
        const p = e === 0 ? [A.s.x1, A.s.y1] : [A.s.x2, A.s.y2];
        const isPin = wireTerminatesAtPin(design, A.w, p[0], p[1]);
        for (let j = 0; j < segs.length; j++) {
          const B = segs[j];
          if (B.w.id === A.w.id || B.w.net === A.w.net || B.w.sheet !== A.w.sheet) continue;
          if (sharesEndpointPin(design, A.w.net, B.w.net)) continue;  /* 同电气节点=结点，非违规（对齐审计 sameNode） */
          if (!B.s.v) continue;                                 /* B 须竖直 */
          if (Math.abs(p[0] - B.s.x1) > 0.5) continue;
          if (p[1] <= Math.min(B.s.y1, B.s.y2) + 0.5 || p[1] >= Math.max(B.s.y1, B.s.y2) - 0.5) continue;
          if (isPin) {
            /* 引脚端点不动 → 挪对方竖线（对方两端均非引脚时） */
            const bpts = B.w.pts;
            if (bpts.some(function (q2) { return wireTerminatesAtPin(design, B.w, q2[0], q2[1]); })) continue;
            const dxs2 = [6, -6, 12, -12];
            for (let k2 = 0; k2 < dxs2.length; k2++) {
              const nx2 = B.s.x1 + dxs2[k2];
              if (Math.abs(nx2 - p[0]) <= 1.5) continue;
              const bSnap = bpts.map(function (zz) { return zz.slice(); });
              for (let q3 = 0; q3 < bpts.length; q3++) {
                if (Math.abs(bpts[q3][0] - B.s.x1) < 0.5 &&
                    bpts[q3][1] >= Math.min(B.s.y1, B.s.y2) - 0.5 &&
                    bpts[q3][1] <= Math.max(B.s.y1, B.s.y2) + 0.5) bpts[q3][0] = nx2;
              }
              if (ptsIntrude(design, B.w, bpts) || !wireInterferenceClean(design, B.w, bpts)) {
                for (let q4 = 0; q4 < bpts.length; q4++) { bpts[q4][0] = bSnap[q4][0]; bpts[q4][1] = bSnap[q4][1]; }
                continue;
              }
              moved++; break;
            }
            if (moved) break;
            continue;
          }
          /* 角点：沿 A 自身水平方向挪 dx（镜像现有竖直 dy） */
          const dxs = [6, -6, 12, -12, 18, -18];
          for (let k = 0; k < dxs.length; k++) {
            const nx = p[0] + dxs[k];
            let ok = Math.abs(nx - B.s.x1) > 1.5;
            if (ok) for (let j2 = 0; j2 < segs.length && ok; j2++) {   /* 新 x 不得落进他网竖线内部 */
              const C2 = segs[j2];
              if (C2.w.id === A.w.id || C2.w.net === A.w.net) continue;
              if (!C2.s.v) continue;
              if (Math.abs(nx - C2.s.x1) <= 1.5 &&
                  p[1] > Math.min(C2.s.y1, C2.s.y2) + 0.5 &&
                  p[1] < Math.max(C2.s.y1, C2.s.y2) - 0.5) ok = false;
            }
            if (!ok) continue;
            const pts = A.w.pts;
            const aSnap = pts.map(function (zz) { return zz.slice(); });
            for (let q = 0; q < pts.length; q++) {
              if (Math.abs(pts[q][0] - p[0]) < 0.5 && Math.abs(pts[q][1] - p[1]) < 0.5) pts[q][0] = nx;
            }
            /* 关键：必须查线间干扰——dx=6 可能距另一竖线 6px 造 C05，
               全模式 wireInterferenceClean 会拒绝并自动尝试 dx=12 */
            if (ptsIntrude(design, A.w, pts) || !wireInterferenceClean(design, A.w, pts)) {
              for (let q5 = 0; q5 < pts.length; q5++) { pts[q5][0] = aSnap[q5][0]; pts[q5][1] = aSnap[q5][1]; }
              continue;
            }
            moved++; break;
          }
          if (moved) break;
        }
        if (moved) break;
      }
    }
    if (!moved) break;
  }
  return design;
}
```

**改动 B：现有竖直方向同步加固**（detouch 内）
- 1204 行条件追加 `|| sharesEndpointPin(design, A.w.net, B.w.net)`（同节点不挪）；
- 1251 行 `if (ptsIntrude(design, A.w, pts))` 改为 `if (ptsIntrude(design, A.w, pts) || !wireInterferenceClean(design, A.w, pts))`（角点分支补线间检查，防挪角点造 C05/C14/新接触）；
- 容量：`moved < 4` → `moved < 16`，`pass < 3` → `pass < 6`（两方向同）。每次接受移动都经全模式验证不新增接触/重叠 → 接触集单调下降，预算保证终止。

**改动 C：管线位置**
- MWESS：现有 `…emergencyRoute(d); enforceC13(d); detouch(d); …`（3656 行族）在 detouch 后追加 `detouchH(d)`（或合并函数）。
- **EVSE：detouch 目前只在管线早段（3671），emergencyRoute（3701）之后没有 detouch** → 在 EVSE 末尾 `crossings(d); audit(d)`（3703）之前追加 `detouch(d); detouchH(d);`。这是 EVSE 应急/修复引入角点无人处理的原因。

**改动 D（可选，同批）：阈值对齐**
- wireInterferenceClean 3169 行 `overlapLen <= 3` → `overlapLen <= 0.01`（与 C14 同口径，F07）。风险：修复拒绝率略升，由 Pareto 向量平衡；建议与 detouch 扩展同批跑基线对比。

### 10.3 预期效果与风险

- 残留 C03（EVSE 2 / MWESS 2-3 处 realBend）全部落入 detouchH 覆盖形态；dx 候选被全模式验证拒绝时自动升档（6→12→18），密集区仍失败则升级 `rerouteWireHard(design, w, true)` 整线重布（已有机构）。
- 风险：低——局部移动、逐候选验证、失败回滚、单调收敛；不改变 strict 契约与网表。需重跑 e2e 确认 C03 下降且 B02/C05/C14/C07/C08 不增。
- 与 parallelOnly 门的关系：改动 A-C 落地后，emergencyRoute 接受的角点接触才有真正的处理者，§9.2 的委托链才闭环。

---

## 11. 证据文件（out_audit/，只读分析产物）

| 文件 | 内容 |
|---|---|
| `_tmp_geo_evse_analysis.json` | 基线版 EVSE C03/C05/C14 对级明细（坐标/段序/stub/via/同名/共享引脚）+ via 直方图 + err/wire 互斥 |
| `_tmp_geo_mwess_analysis.json` | 基线版 MWESS B02 全 37 条清单（含器件坐标）+ C03 明细 + via 直方图 |
| `_tmp_geo_context.json` | W-N169/A1 引脚列、XR001A×PJ2（fixCrossXrefs 候选算术命中）、RS485A 三胞胎几何取证 |
| `_tmp_geo_evse_run1.canonical.json` / `_tmp_geo_evse_run3.canonical.json` | 确定性比对样本（SHA-256 一致，646,365 B） |
| `_tmp_geo_verify_current.json` | 最近一次 hash-guarded 验证（11:10 版；EVSE 稳定、MWESS 混版标注 stable:false）+ C03 角点/共线/引脚分类 |
| `_tmp_geo_evse.js` / `_tmp_geo_mwess.js` / `_tmp_geo_context.js` / `_tmp_geo_verify.js` | 分析脚本（可复跑；verify 带运行前后引擎哈希守卫） |

基线审计产物对照：`evse-audit.json`（10:43:55 刷新）、`mwess-audit.json`（10:45:29 刷新）与 `tests/e2e-baseline.json` 数字一致（EVSE 223/314/314，C03=19/C05=10/C14=8/C07=1/C08=13；MWESS 785/1122/1085，B02=37/C03=60/C08=18）。

---

## 12. 一句话总结

MWESS 的 strict 契约真实有效（不穿器件、不兜底重叠）；EVSE 仍跑在旧兜底链上（F01）。基线 C03 主体是"审计计端点接触、生成只补 interior"的口径差（EVSE 引脚列穿越 F03 + MWESS 共线断点伪影）；C05/C14 主体是修复器 oracle 不一致+守卫不完备的互相制造（F04/F05/F07/F09）；B02 是密集尾排通道容量与 A* 不完备叠加（F13+布局）。确定性实证成立。lead 的统一 oracle+Pareto 方向正确、目标维度显著下降，但"任一维度不得上升"尚未闭环：detouch 水平方向（§10）、xref 移动步骤接入向量（F06）、c08 守卫与 repairVec 性能（F11）是下一步关键；parallelOnly 门必须与 detouch 扩展捆绑，否则 C03 随应急布线量上升。