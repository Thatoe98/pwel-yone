// Starts the app in dev mode with demo data (only seeds an empty database).
import { spawn } from 'node:child_process'

const child = spawn('npx', ['electron-vite', 'dev'], {
  stdio: 'inherit',
  shell: true,
  env: { ...process.env, PWEL_SEED: '1' }
})
child.on('exit', (code) => process.exit(code ?? 0))
