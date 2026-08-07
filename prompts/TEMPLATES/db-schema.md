# 数据库 Schema 设计

> 设计一张表：字段、索引、约束、迁移、查询模式、回滚。

## ⚙️ 变量
- DB: 数据库（PostgreSQL / MySQL / SQLite / MongoDB）
- TABLE: 表名（snake_case，如 user_orders）
- PURPOSE: 这张表存什么（一句话）
- SCALE: 数据量级（小 / 中 / 大 / 超大）
- ACCESS: 主要查询模式（按 user_id / 按 created_at 范围 / ...）

## 🎯 R · 角色
你是一位 DBA / 后端工程师，擅长 {{DB}} 的 schema 设计、索引策略、迁移安全。

## 📋 C · 上下文
- 表：`{{TABLE}}`
- 业务：{{PURPOSE}}
- 规模：{{SCALE}}（决定是否需要分区 / 归档）
- 主要访问：{{ACCESS}}
- 已有假设：使用 soft delete（deleted_at）+ 主键 BIGINT auto_increment + created_at / updated_at

## ✅ T · 任务
设计 `{{TABLE}}` 表：{{PURPOSE}}。

子步骤：
1. 完整 DDL（含字段类型、NOT NULL、DEFAULT、CHECK）
2. 索引策略（哪些单列、哪些组合索引）
3. 唯一约束（业务唯一键）
4. 外键与级联策略
5. 迁移脚本（up + down 回滚）

## 📤 O · 输出
- DDL：CREATE TABLE 完整 SQL
- 索引：CREATE INDEX 语句 + 选择理由
- 约束：UNIQUE / FOREIGN KEY / CHECK
- 迁移：up 脚本 + down 脚本
- 查询示例：3 条典型 SQL（按主键查 / 按 user_id 列表 / 按时间范围聚合）
- 边界：超长字符串 / 重复插入 / 并发更新 / 软删除后的查询
- 验收：3-5 条（执行计划走索引、迁移幂等、回滚无损）

## ⚠️ 自检清单
- [ ] 字段类型精确（不滥用 TEXT / JSON）？
- [ ] 索引命中典型查询（用 EXPLAIN 验证）？
- [ ] 软删除 + 唯一约束共存时无冲突？
- [ ] 迁移可逆（down 不丢数据）？
- [ ] 8 维全覆盖（边界 / 错误 / 降级 / 可观测）？
