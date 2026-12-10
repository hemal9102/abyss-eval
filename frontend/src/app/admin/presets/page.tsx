import { requireAdmin } from "@/lib/auth";
import { getDb, initDb } from "@shared/db";
import { deletePresetAction, savePresetAction } from "../actions";
import type { Preset } from "@shared/types";

export const dynamic = "force-dynamic";

export default async function AdminPresetsPage({ searchParams }: { searchParams: Promise<{ saved?: string; error?: string }> }) {
  await requireAdmin();
  await initDb();
  const params = await searchParams;
  const presets = await getDb().prepare("SELECT * FROM presets ORDER BY sort").all() as Preset[];

  return (
    <>
      <div className="admin-head">
        <div><span className="eyebrow">продукт</span><h1>Режимы</h1></div>
        <span className="badge">{presets.filter((p) => p.active).length} активных</span>
      </div>
      {params.saved && <div className="form-ok mb-16">Сохранено. Обновится в приложении.</div>}
      {params.error && <div className="form-error mb-16">Заполни название и промпт.</div>}
      <p className="small muted mb-16">Системный промпт задаёт характер. Не обещай в тексте того, чего нет (интернет, файлы). Базовый промпт ABYSS добавляется автоматически.</p>

      <div className="panel mb-24">
        <div className="panel-head"><h2 className="h3" style={{ fontSize: 16 }}>Новый режим</h2></div>
        <div className="panel-body">
          <form action={savePresetAction} className="grid-2">
            <input type="hidden" name="active" value="1" />
            <label className="field"><span>Название</span><input className="input" name="title" maxLength={60} required /></label>
            <label className="field"><span>Символ</span><input className="input" name="emoji" maxLength={4} defaultValue="◈" /></label>
            <label className="field"><span>Описание</span><input className="input" name="description" maxLength={160} required /></label>
            <label className="field"><span>Сортировка</span><input className="input" name="sort" type="number" defaultValue={10} /></label>
            <label className="field" style={{ gridColumn: "1 / -1" }}><span>Системный промпт</span><textarea className="textarea" name="systemPrompt" required /></label>
            <div><button className="btn btn-primary" type="submit">Создать</button></div>
          </form>
        </div>
      </div>

      <div className="stack">
        {presets.map((preset) => (
          <details className="panel" key={preset.id}>
            <summary style={{ padding: "14px 18px", cursor: "pointer" }}>
              <span className="mono lime">{preset.emoji}</span> <b>{preset.title}</b>{" "}
              <span className="tiny dim">{preset.active ? "активен" : "выключен"} · {preset.description}</span>
            </summary>
            <div className="panel-body">
              <form action={savePresetAction} className="grid-2">
                <input type="hidden" name="id" value={preset.id} />
                <label className="field"><span>Название</span><input className="input" name="title" defaultValue={preset.title} required /></label>
                <label className="field"><span>Символ</span><input className="input" name="emoji" defaultValue={preset.emoji} maxLength={4} /></label>
                <label className="field"><span>Описание</span><input className="input" name="description" defaultValue={preset.description} /></label>
                <label className="field"><span>Сортировка</span><input className="input" name="sort" type="number" defaultValue={preset.sort} /></label>
                <label className="field" style={{ gridColumn: "1 / -1" }}><span>Промпт</span><textarea className="textarea" name="systemPrompt" defaultValue={preset.system_prompt} /></label>
                <label className="checkbox"><input type="checkbox" name="active" value="1" defaultChecked={preset.active === 1} /> Активен</label>
                <div className="row">
                  <button className="btn btn-primary btn-sm" type="submit">Сохранить</button>
                  <button className="btn btn-danger btn-sm" type="submit" formAction={deletePresetAction}>
                    Удалить
                  </button>
                </div>
              </form>
            </div>
          </details>
        ))}
      </div>
    </>
  );
}
