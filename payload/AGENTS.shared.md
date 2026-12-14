## 共享 AI 开发体系

> 开发决策前先读当前项目 `AGENTS.md`（目标、授权与约束）；仅按需加载当前阶段所需入口与 reference，不整库预载。

### 按需路由

| 触发场景 / 关键词 | 唯一入口 |
| :--- | :--- |
| **普通开发 / 调查 / 设计 / 验证 / Review** | `.agents/skills/development-lifecycle/SKILL.md` · 命名流程 `.agents/workflows/README.md`（限定范围时只做该范围） |
| **打开或查看擎天 / AI 开发体系大盘** | `.agents/wiki/skills/tools/qingtian-dashboard/SKILL.md`（纯讨论设计不启动） |
| **修改 AI 规则 / Skill 拓扑 / 开发体系** | `.agents/wiki/skills/process/agent-instructions-governance/SKILL.md`（找现有 owner，做最小可验证改动） |
| **记录想法 / 沉淀文档 / 新增知识文档** | 先守目标项目目录与命名规范（跨仓库适用），有疑问查 `.agents/wiki/skills/process/project-knowledge-governance/SKILL.md` |
| **通用术语**（仅作请求时触发：`沉淀` / `落地` / `推广` / `炼化` / `树形展开`） | [默认术语库](.agents/wiki/knowledge/glossary.md)（文档分权威现态型与时点堆叠型；流程分轻 `*.sop.md` 与重 `Skill`） |

### 通用硬边界

- **阶段标记**：每条用户可见普通文字消息须含恰好一个真实阶段标记（同阶段进度与最终答复不省略）；项目格式与 tracing 插件优先，兜底用 `[step: understanding/designing/working/reviewing/verifying/fixing/retrospective/finishing]`；工具调用、对外产物、机器协议与静默协议不插入。
- **变更安全与唯一 Owner**：保护并发改动，无明确或项目级授权不提交/推送/建 PR/发布/部署；先找权威 owner 复用或修正，不复制规则或造平行状态。
- **验证与收尾**：修异常先定可观察条件并验证（改 TS 必跑类型检查）；源码验证后做 diff-only 可维护性检查与实现 Review；收尾核对最小完整结果、证据与未验证边界。
- **上游同步**：受管 Skill 由 `ai-development-system` 维护，项目专项留在本仓；升级经同步工具审差异，不直接覆盖受管文件。
