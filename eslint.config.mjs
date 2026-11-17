import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const config = [
  ...nextVitals,
  ...nextTs,
  {
    // three.js / R3F : on mute volontairement les objets de la scène (matériaux, textures, contrôles)
    // hors du cycle React — c'est le modèle de programmation de three.js, pas un état React.
    files: ["src/components/three/**", "src/features/configurator/zone-textures.tsx", "src/features/configurator/configurator-scene.tsx"],
    rules: { "react-hooks/immutability": "off" },
  },
  { ignores: [".next/**", "node_modules/**", "src/generated/**", "playwright-report/**", "test-results/**", "next-env.d.ts"] },
];

export default config;
