import { spawn } from 'node:child_process'

const children = []

function run(command, args, env = {}) {
  const child = spawn(command, args, {
    stdio: 'inherit',
    env: { ...process.env, ...env },
  })
  children.push(child)
  child.on('exit', (code, signal) => {
    if (signal) return
    if (code && code !== 0) {
      process.exitCode = code
      stop()
    }
  })
  return child
}

function stop() {
  for (const child of children) {
    if (!child.killed) child.kill('SIGTERM')
  }
}

process.on('SIGINT', () => {
  stop()
  process.exit(0)
})

process.on('SIGTERM', () => {
  stop()
  process.exit(0)
})

run('node', ['server/index.js'], { PORT: '5174' })
run('vite', ['--host', '127.0.0.1'])
