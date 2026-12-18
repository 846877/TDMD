// Petites icônes dessinées en SVG (aucune image externe).
type P = { size?: number };

const svg = (size: number, d: React.ReactNode) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>
);

export const IconPlay = ({ size = 18 }: P) => svg(size, <><circle cx="12" cy="12" r="9" /><path d="M10 8.5v7l5.5-3.5z" fill="currentColor" /></>);
export const IconScroll = ({ size = 18 }: P) => svg(size, <><path d="M7 4h11a2 2 0 0 1 2 2v1H9" /><path d="M9 7v11a2 2 0 0 1-4 0V6a2 2 0 0 1 2-2" /><path d="M9 18h9a2 2 0 0 0 2-2V9" /><path d="M12 11h5M12 14h5" /></>);
export const IconEgg = ({ size = 18 }: P) => svg(size, <path d="M12 3c3.5 0 6.5 5.2 6.5 9.6A6.5 6.5 0 0 1 5.5 12.6C5.5 8.2 8.5 3 12 3z" />);
export const IconTrophy = ({ size = 18 }: P) => svg(size, <><path d="M8 4h8v5a4 4 0 0 1-8 0z" /><path d="M8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4" /><path d="M12 13v4M8.5 20h7M10 17h4" /></>);
export const IconHammer = ({ size = 18 }: P) => svg(size, <><path d="M14 6l4 4" /><path d="M11 3l7 7-2 2-7-7z" /><path d="M12 9L4 17a1.5 1.5 0 0 0 2 2l8-8" /></>);
export const IconPin = ({ size = 16 }: P) => svg(size, <><path d="M12 21s-6-5.3-6-10a6 6 0 0 1 12 0c0 4.7-6 10-6 10z" /><circle cx="12" cy="11" r="2.2" /></>);
export const IconCopy = ({ size = 16 }: P) => svg(size, <><rect x="9" y="9" width="11" height="11" rx="2" /><path d="M5 15V5a2 2 0 0 1 2-2h8" /></>);
export const IconCheck = ({ size = 16 }: P) => svg(size, <path d="M5 12.5l4.5 4.5L19 7.5" />);
export const IconBack = ({ size = 16 }: P) => svg(size, <path d="M15 5l-7 7 7 7" />);
export const IconSearch = ({ size = 16 }: P) => svg(size, <><circle cx="11" cy="11" r="6.5" /><path d="M20 20l-4.2-4.2" /></>);
export const IconRoute = ({ size = 16 }: P) => svg(size, <><circle cx="6" cy="18" r="2.2" /><circle cx="18" cy="6" r="2.2" /><path d="M8 18h7a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h7" /></>);

/** Œuf de Dofus coloré, avec reflet. */
export function DofusEgg({ color, size = 44 }: { color: string; size?: number }) {
  return (
    <svg width={size} height={size * 1.2} viewBox="0 0 40 48" aria-hidden="true">
      <defs>
        <radialGradient id={`g${color.slice(1)}`} cx="35%" cy="30%" r="75%">
          <stop offset="0%" stopColor="#fff" stopOpacity=".85" />
          <stop offset="25%" stopColor={color} />
          <stop offset="100%" stopColor="#000" stopOpacity=".55" />
        </radialGradient>
      </defs>
      <path d="M20 2C29 2 37 15 37 27a17 17 0 0 1-34 0C3 15 11 2 20 2z" fill={color} />
      <path d="M20 2C29 2 37 15 37 27a17 17 0 0 1-34 0C3 15 11 2 20 2z" fill={`url(#g${color.slice(1)})`} />
    </svg>
  );
}

/** Couleur approximative de chaque Dofus, d'après son nom. */
export function dofusColor(name: string) {
  const n = name.toLowerCase();
  const table: [string, string][] = [
    ["pourpre", "#8e2fbf"], ["émeraude", "#1fa85a"], ["turquoise", "#20b8c4"], ["cawotte", "#f08a24"],
    ["vulbis", "#9a3df0"], ["glaces", "#9fd8f5"], ["tacheté", "#d9c28a"], ["dofawa", "#e6d3a3"],
    ["ébène", "#2a2a35"], ["ivoire", "#efe6cf"], ["ocre", "#d8962b"], ["kaliptus", "#5d9e3c"],
    ["nébuleux", "#5b6bd6"], ["dokille", "#c9b89a"], ["dolmanax", "#8b6b4a"], ["dotruche", "#b68d5a"],
    ["veilleurs", "#2c5fa8"], ["dokoko", "#7a4a2a"], ["abyssal", "#163a63"], ["forgelave", "#d8442a"],
    ["scintillant", "#d7e3ee"], ["argenté", "#b8c3cc"], ["cacao", "#6b3f22"], ["domakuro", "#3b1f3f"],
    ["dorigami", "#e8d9b8"], ["cauchemar", "#4a1d5e"], ["pin", "#2f6b3a"], ["sylvestre", "#3f8f3a"],
    ["verdoyant", "#6cc04a"], ["jyfus", "#f2c94c"], ["dofoozbz", "#e05fa8"], ["source", "#4fc3e8"],
  ];
  return table.find(([k]) => n.includes(k))?.[1] ?? "#c9a45c";
}
export const IconX = ({ size = 16 }: P) => svg(size, <path d="M6 6l12 12M18 6L6 18" />);
export const IconList = ({ size = 16 }: P) => svg(size, <><path d="M9 6h11M9 12h11M9 18h11" /><path d="M4 6l1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2" /></>);
export const IconMinimize = ({ size = 16 }: P) => svg(size, <><path d="M4 14h6v6M20 10h-6V4" /><path d="M14 10l7-7M3 21l7-7" /></>);
export const IconExpand = ({ size = 16 }: P) => svg(size, <><path d="M15 3h6v6M9 21H3v-6" /><path d="M21 3l-7 7M3 21l7-7" /></>);
export const IconNext = ({ size = 16 }: P) => svg(size, <path d="M9 5l7 7-7 7" />);
export const IconGuild = ({ size = 18 }: P) => svg(size, <><path d="M12 3l7 3v5c0 4.5-3 8.3-7 10-4-1.7-7-5.5-7-10V6z" /><path d="M9 12l2 2 4-4" /></>);
export const IconRefresh = ({ size = 16 }: P) => svg(size, <><path d="M20 11a8 8 0 0 0-14.5-4.5L4 8" /><path d="M4 4v4h4" /><path d="M4 13a8 8 0 0 0 14.5 4.5L20 16" /><path d="M20 20v-4h-4" /></>);
export const IconLink = ({ size = 16 }: P) => svg(size, <><path d="M14 4h6v6" /><path d="M20 4l-9 9" /><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" /></>);
export const IconCart = ({ size = 16 }: P) => svg(size, <><path d="M3 4h2l2.4 11h10.2L20 8H6.2" /><circle cx="9" cy="19" r="1.4" /><circle cx="17" cy="19" r="1.4" /></>);
export const IconSun = ({ size = 16 }: P) => svg(size, <><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></>);
