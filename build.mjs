// Compila los tres juegos, cada uno en su subcarpeta, y copia la página de inicio.
// Resultado en dist/:  /  (inicio) · /origen/ · /pinpals/ · /atraco/
import { execSync } from 'node:child_process';
import { cpSync, rmSync, mkdirSync } from 'node:fs';

const GAMES = ['origen', 'pinpals', 'atraco'];
rmSync('dist', { recursive: true, force: true });
mkdirSync('dist');
for (const g of GAMES) {
  console.log(`\n▸ ${g}`);
  execSync(`npx vite build ${g} --base /${g}/ --outDir ../dist/${g} --emptyOutDir`, { stdio: 'inherit' });
}
cpSync('home', 'dist', { recursive: true });
console.log('\n✓ dist/ listo');
