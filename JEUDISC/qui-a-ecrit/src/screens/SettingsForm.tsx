import type { Settings } from "../lib/types";
import { Stepper, Switch } from "../ui/kit";

export function SettingsForm({ s, set, playable, authors }: { s: Settings; set: (s: Settings) => void; playable: number; authors: number }) {
  const max = Math.max(1, playable);
  return (
    <div className="space-y-3">
      <Stepper label="Manches" value={Math.min(s.rounds, max)} min={1} max={max} set={(rounds) => set({ ...s, rounds })} />
      <Stepper label="Points par bonne réponse" value={s.points} min={10} max={10000} step={10} set={(points) => set({ ...s, points })} />
      <Switch label="Chronomètre" on={s.timer !== null} set={(v) => set({ ...s, timer: v ? 30 : null })} />
      {s.timer !== null && <Stepper label="Temps pour voter" value={s.timer} min={5} max={300} step={5} unit="s" set={(timer) => set({ ...s, timer })} />}
      <Switch label="Ordre aléatoire" on={s.random} set={(random) => set({ ...s, random })} />
      {authors > 3 && (
        <label className="flex items-center justify-between gap-3"><span className="font-semibold">Suspects proposés</span>
          <select className="field !w-auto" value={s.choices ?? ""} onChange={(e) => set({ ...s, choices: e.target.value ? Number(e.target.value) : null })}>
            <option value="">Tous ({authors})</option>{[3, 4, 6, 8, 10].filter((n) => n < authors).map((n) => <option key={n} value={n}>{n} par manche</option>)}
          </select>
        </label>
      )}
    </div>
  );
}
