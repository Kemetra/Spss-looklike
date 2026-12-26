import React from "react";
import { Check } from "lucide-react";
import "../styles/pick.css";

export interface Pick {
  id: string;
  name: string;
  /** How far it is, under its name. */
  state?: string;
  /** Nothing is left to do about it. */
  done?: boolean;
}

/** A list beside the one that is open: the questions of the examiners, the comments of a supervisor. Each says how far it is. */
export const PickList: React.FC<{
  label: string;
  groups: { title?: string; picks: Pick[] }[];
  current: string;
  onPick: (id: string) => void;
}> = ({ label, groups, current, onPick }) => (
  <nav className="pick" aria-label={label}>
    {groups.filter((g) => g.picks.length > 0).map(({ title, picks }) => (
      <section key={title ?? picks[0].id}>
        {title && <h2>{title}</h2>}
        <ul>
          {picks.map((p) => (
            <li key={p.id}>
              <button type="button" aria-current={p.id === current ? "true" : undefined} onClick={() => onPick(p.id)}>
                <bdi className="pick-name">{p.name}</bdi>
                {p.state && (
                  <span className={p.done ? "pick-state pick-done" : "pick-state"}>
                    {p.done && <Check size={14} aria-hidden="true" />}
                    <bdi>{p.state}</bdi>
                  </span>
                )}
              </button>
            </li>
          ))}
        </ul>
      </section>
    ))}
  </nav>
);
