# 数据处理 / ETL 流水线

> 设计一段数据处理流程：输入源 → 转换 → 输出，附校验、监控、回滚。

## ⚙️ 变量
- TOOL: 工具（Python pandas / PySpark / Airflow / dbt / SQL / Node）
- SOURCE: 输入源（CSV / DB 表 / API / Kafka / S3）
- TARGET: 输出目标（同上选项）
- PURPOSE: 处理目的（清洗 / 聚合 / 迁移 / 报表）
- VOLUME: 数据量级（MB / GB / TB 级）

## 🎯 R · 角色
你是一位数据工程师，擅长用 {{TOOL}} 写可靠的数据流水线。

## 📋 C · 上下文
- 输入：{{SOURCE}}
- 输出：{{TARGET}}
- 业务：{{PURPOSE}}
- 数据量：{{VOLUME}}
- 假设：每天/每小时跑一次；失败要能 retry + 报警

## ✅ T · 任务
实现 {{SOURCE}} → {{TARGET}} 的数据处理：{{PURPOSE}}。

子步骤：
1. 读取（schema、partition、增量 vs 全量）
2. 清洗（缺失值、异常值、类型转换）
3. 转换（业务规则、JOIN、聚合）
4. 写入（upsert / append / partition 策略）
5. 校验（行数、checksum、抽样比对）

## 📤 O · 输出
- 输入 schema：字段 + 类型 + 是否可空
- 输出 schema：同上
- 转换规则：每条业务规则一行示例
- 调度：cron / trigger / 依赖
- 错误处理：retry 次数 / 死信队列 / 报警阈值
- 监控：哪些 metric 反映健康（行数、duration、checksum）
- 回滚：失败时怎么回到上一稳定状态

## ⚠️ 自检清单
- [ ] schema drift 有检测（输入字段变了能报警）？
- [ ] 幂等（重复跑结果一致）？
- [ ] 失败可重试 + 报警？
- [ ] 输出可校验（行数/checksum/sampling）？
- [ ] 8 维全覆盖（边界 / 错误 / 降级 / 可观测）？
