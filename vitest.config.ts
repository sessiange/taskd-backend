// Importe la fonction qui décrit la configuration de Vitest
import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Permet d'utiliser les alias de chemins de tsconfig.json
  resolve: { tsconfigPaths: true },
  test: {
    // Rend describe, it et expect disponibles partout
    globals: true,
    // Dossier de départ
    root: './',
    // Fichiers considérés comme des tests unitaires
    include: ['**/*.spec.ts'],
    // Mesure de la part du code exécutée par les tests
    coverage: {
      // Outil de mesure (@vitest/coverage-v8, déjà installé)
      provider: 'v8',
      // Minimums exigés par le guide, en pourcentage
      thresholds: { lines: 80, branches: 75, functions: 80 },
    },
  },
});