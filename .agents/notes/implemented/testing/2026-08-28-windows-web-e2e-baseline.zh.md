# Agent Note: Web e2e fixture 在 Windows 主机上可回放

Status: implemented

[English](2026-08-28-windows-web-e2e-baseline.md) | 中文

## 问题

在 Windows 主机上，`DSH_SNAPSHOT=replay pnpm run test:web` 的 326 个测试中有 39 个失败，而 CI 在 Linux 上全部通过。基线原因有三处，均与产品代码无关：seed fixture 的 realization 将 `{{cwd}}` 以普通字符串拼接写入 fixture JSONL，未做 JSON 字符串转义，盘符路径（`B:\...`）直接破坏头行的 `JSON.parse`；persisted-replay 比较逐字比较 `clientTimeZone`，任何不在录制方 `Asia/Shanghai` 时区的主机都会在所有含用户消息的 fixture 上发散；shipped-composition 规格无条件期望 `bash`，而 base 层在 win32 上挂载的是 `pwsh` 而非 `bash`。

## 决策

`realizeSeedFixture` 在唯一的替换点对写入 JSON 字符串上下文的 cwd 做转义（反斜杠与引号）；占位符只出现在 JSON 字符串内，因此 realized 后的 fixture 在所有平台都能解析。`normalizeWebSessionVolatiles` 将每一处 `clientTimeZone` 字符串在比较双方替换为 `{{clientTimeZone}}` 占位符，使录制时区与会话 id 一样成为易变字段——已提交的 fixture 保持逐字节不变。persisted-replay 比较通过 `cwdAliases` 同时提供工作区路径的双倍分隔符拼写，因为持久化的 runtime-context 快照在所有平台上都以 JSON 转义形式存储文本，Windows 盘符路径在消息文本中因此呈现为双倍反斜杠。`normalizeAria` 对渲染已存储指令文本的区域先应用同样的双倍分隔符拼写，再进行 basename token 替换。`shipped-composition.e2e.ts` 依据 `process.platform` 推导 shell 工具名、后台命令与 job id（POSIX 用 `bash`/`printf`，win32 用 `pwsh`/`echo`），并让 `pwsh` 保持在期望花名册的排序位置上；`plugin-config.e2e.ts` 以同样方式读取终端超时默认值。

十一个场景的录制 fixture 或钉住的 golden 绑定了 POSIX `bash` 表面，通过 `describe.skipIf(process.platform === 'win32')` 附原因注释保持 POSIX-only：base 层在 win32 上以 `pwsh` 替换该表面，录制下的提示词、钉住的 system prompt 与 bash 工具行在 win32 上无法回放，直到出现 win32 录制的 fixture 集。上述平台感知期望在所有主机上都保持生效，因为已发布组合是值得行使的真实 Windows 表面。

## 替代方案

**改写已提交 fixture，让其自行转义路径。** 被否决：占位符本身就是可移植性机制；转义应当发生在宿主相关值进入 fixture 文本的那一处，而不是分散在每个录制文件里。

**将 Playwright 上下文的 `timezoneId` 钉为 `Asia/Shanghai`。** 在 replay 通道被否决：页面在数十个规格中各自独立创建，钉住需要在每个创建点强制执行，而归一化器已经在一处同时拥有比较双方。需要观察特定时区的场景仍可显式使用钉住。

**在 win32 上平台跳过 shipped-composition 场景。** 被否决：该组合是 Windows 上真实发布的表面；断言其 win32 花名册是在行使它，而不是放弃它。

## 后果

replay 通道不再要求 Linux 主机：fixture realization、persisted-replay 比较与 shipped 花名册断言都与主机无关。归一化器的占位符也让未来的录制天然可移植——任何时区录制的 fixture 都能在其他时区回放。需要特定时区进入模型可见内容的场景，仍必须显式钉住。
