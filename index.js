/**
 * Шлюз записи в Яндекс 360 (Вики / Трекер / Формы) на уровне DSH.
 *
 * Перехватывает tools/pre-execute: любой инструмент MCP Яндекс 360, который не
 * входит в белый список чтения, получает решение { kind: "ask" } — вызов
 * останавливается и требует явного подтверждения пользователя через approval-шов,
 * прежде чем дойти до сервера. Инструменты чтения проходят свободно.
 *
 * Режим задаётся в config строки плагина (cordis.patch.yml профиля):
 *   mode: "ask"  (по умолчанию) — спрашивать подтверждение на запись;
 *   mode: "deny" — всегда запрещать запись;
 *   mode: "off"  — шлюз выключен, всё проходит.
 */
const PREFIXES = ["mcp__wiki__", "mcp__tracker__", "mcp__forms__"];

/** Инструменты записи — проверяются ПЕРВЫМИ, даже если имя начинается с read-глагола
 * (каталоги серверов в preview и могут добавить пишущий инструмент с именем вида Get...). */
const WRITE_RE = new RegExp(
  "^mcp__(wiki|tracker|forms)__" +
    "(Create|Update|Delete|Add|Move|Remove|Append|Upload|Grant|Publish|Unpublish|Submit" +
    "|Modify|Patch|Transition|Bulk|Save|Set|Edit|Restore|Revoke" +
    "|(Get|List|Search|Find|Suggest)(And|Or)?(Create|Delete|Update|Replace|Rename)" +
    "|create_|update_|delete_|add_|move_|remove_|append_|upload_|grant_|publish_|unpublish_" +
    "|submit_|modify_|patch_|transition_|bulk_|save_|set_|edit_|restore_|revoke_)",
  "i"
);

/** Инструменты только для чтения (свободный проход). */
const READ_RE = new RegExp(
  "^mcp__(wiki|tracker|forms)__" +
    "(Get|List|Search|Find|Download|Resolve|Suggest|Query|Trace|Inspect|Fetch|View" +
    "|get_|list_|search_|find_|query_|trace_|inspect_|fetch_|view_)",
  "i"
);

const MODES = new Set(["ask", "deny", "off"]);

/** Нормализация режима шлюза из config строки плагина. */
function normalizeMode(config) {
  const raw = typeof config === "string" ? config : config?.mode;
  const mode = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  return MODES.has(mode) ? mode : "ask";
}

export const name = "yandex360-write-gate";

/**
 * @param {import('@deepseek-ai/cordis').Context} ctx
 * @param {{ mode?: string }} [config]
 * @returns {(() => void) | undefined} cleanup, снимающий слушатель при выгрузке плагина
 */
export function apply(ctx, config) {
  const mode = normalizeMode(config);

  const dispose = ctx.on("tools/pre-execute", async (exec, next) => {
    const tool = exec?.name ?? "";
    if (!PREFIXES.some((p) => tool.startsWith(p))) return next();

    // submit_form с dry_run=true — проверка формы без записи, пропускаем.
    if (tool === "mcp__forms__submit_form" && exec?.arguments?.dry_run === true) {
      return next();
    }

    // Пишущие глаголы проверяются первыми; всё, что не запись и начинается
    // с read-глагола, проходит свободно.
    if (!WRITE_RE.test(tool) && READ_RE.test(tool)) return next();

    if (mode === "off") return next();
    if (mode === "deny") {
      return {
        kind: "deny",
        reason:
          `Запись в Яндекс 360 запрещена шлюзом (mode: deny): инструмент "${tool}" меняет данные. ` +
          `Write to Yandex 360 is denied by the gate (mode: deny): "${tool}" mutates data.`
      };
    }
    return {
      kind: "ask",
      reason:
        `Запись в Яндекс 360: инструмент "${tool}" меняет данные (Вики/Трекер/Формы). ` +
        `Требуется явное подтверждение перед выполнением. ` +
        `Yandex 360 write: "${tool}" mutates data and needs explicit confirmation.`
    };
  });

  return typeof dispose === "function" ? dispose : undefined;
}
