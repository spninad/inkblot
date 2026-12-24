import { spawn } from 'node:child_process';
import { createPreviewServer, type ServeOptions } from '../serve/server.js';

function openBrowser(url: string): void {
  const [command, args] =
    process.platform === 'darwin'
      ? ['open', [url]]
      : process.platform === 'win32'
        ? ['cmd', ['/c', 'start', '', url]]
        : ['xdg-open', [url]];
  const child = spawn(command, args, { stdio: 'ignore', detached: true });
  child.on('error', () => console.log('   Could not open a browser. Open the URL above.'));
  child.unref();
}

export async function runServe(options: ServeOptions & { open?: boolean }): Promise<void> {
  try {
    const preview = await createPreviewServer(options);
    console.log(`\n✒️  Inkblot preview of ${preview.root}`);
    console.log(`   👉 ${preview.url}`);
    if (options.edit) console.log('   Editing is on: text files can be changed and saved.');
    if (options.scripts === false) console.log('   Scripts in previewed files are disabled.');
    if (options.host && !['127.0.0.1', 'localhost', '::1'].includes(options.host))
      console.log(
        `   ⚠️  Listening on ${options.host}: anyone who can reach this port can read these files${options.edit ? ' and edit them' : ''}.`,
      );
    else if (process.env.SSH_CONNECTION)
      console.log(`   From your machine: ssh -L ${preview.port}:localhost:${preview.port} <this host>`);
    console.log('   Press Ctrl+C to stop.\n');
    if (options.open) openBrowser(preview.url);
  } catch (error: any) {
    const message =
      error.code === 'EADDRINUSE'
        ? `Port ${options.port} is already in use.`
        : error.code === 'ENOENT'
          ? `Directory not found: ${options.directory}`
          : error.message;
    console.error(`\n❌ Error: ${message}\n`);
    process.exit(1);
  }
}
