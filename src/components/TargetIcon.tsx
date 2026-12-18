import { useState } from "react";
import { dofusFor, type AllData } from "../lib/guides";
import type { RouteTarget } from "../lib/route";
import { DofusEgg, dofusColor, IconScroll, IconTrophy } from "./Icons";

/** Image officielle du Dofus (téléchargée par le script de données), œuf dessiné en secours. */
export function DofusImage({ id, name, size = 52 }: { id: number; name: string; size?: number }) {
  const [failed, setFailed] = useState(false);
  if (failed) return <DofusEgg color={dofusColor(name)} size={size * 0.8} />;
  return (
    <img className="dofus-img" style={{ width: size, height: size }} src={`./dofus/${id}.png`} alt="" loading="lazy"
      onError={() => setFailed(true)} />
  );
}

/** Icône d'un guide : le Dofus s'il y en a un, sinon trophée (succès) ou parchemin (quête). */
export function TargetIcon({ data, target, size = 40 }: { data: AllData; target: RouteTarget; size?: number }) {
  const d = dofusFor(data, target);
  if (d) return <DofusImage id={d.id} name={d.name} size={size} />;
  return (
    <span className="target-icon" style={{ width: size, height: size }}>
      {target.kind === "achievement" ? <IconTrophy size={size * 0.5} /> : <IconScroll size={size * 0.5} />}
    </span>
  );
}
